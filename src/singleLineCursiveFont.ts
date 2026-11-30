import { Point2D } from './types';

/**
 * True Single-Line (Single-Stroke) Brazilian School Cursive & Stick/Bastão Vector Font.
 * Coordinates are normalized:
 *   x: 0.0 .. width (typically 0.55 .. 1.0)
 *   y: 0.0 = baseline, -0.55 = x-height, -1.0 = cap-height / ascender, +0.35 = descender (g, j, p, q, y)
 * Every cursive lowercase letter starts near (0.0, -0.10) and exits near (w, -0.10)
 * so the plotter pen writes ENTIRE WORDS continuously in ONE SINGLE STROKE without lifting off the paper!
 */

interface SingleLineGlyph {
  w: number;
  // Primary continuous stroke (connected from previous letter to next letter in cursive mode!)
  strokes: Array<Array<[number, number]>>;
  // Optional secondary marks (dot on i/j, cross on t, accents, cedilla) drawn after the word or letter
  accents?: Array<Array<[number, number]>>;
  connectsLeft?: boolean;
  connectsRight?: boolean;
}

/**
 * Evaluates a smooth Catmull-Rom spline through control points for fluid, natural cursive loops
 */
export function sampleSmoothSpline(
  pts: Array<[number, number]>,
  segmentsPerSpan = 6
): Point2D[] {
  if (pts.length <= 2) {
    return pts.map(([x, y]) => ({ x, y }));
  }
  const out: Point2D[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];

    for (let s = 0; s < segmentsPerSpan; s++) {
      const t = s / segmentsPerSpan;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1[0] +
          (-p0[0] + p2[0]) * t +
          (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
          (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const y =
        0.5 *
        (2 * p1[1] +
          (-p0[1] + p2[1]) * t +
          (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
          (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      out.push({ x, y });
    }
  }
  const last = pts[pts.length - 1];
  out.push({ x: last[0], y: last[1] });
  return out;
}

// ============================================================================
// 1. BRAZILIAN SCHOOL CURSIVE (SINGLE-LINE CONTINUOUS — NO PEN LIFT PER WORD!)
// ============================================================================
const CURSIVE_GLYPHS: Record<string, SingleLineGlyph> = {
  a: {
    w: 0.68,
    connectsLeft: true,
    connectsRight: true,
    strokes: [
      [
        [0.0, -0.10],
        [0.14, -0.45],
        [0.36, -0.54],
        [0.52, -0.42],
        [0.48, -0.12],
        [0.24, 0.0],
        [0.08, -0.18],
        [0.18, -0.48],
        [0.44, -0.52],
        [0.54, -0.30],
        [0.54, -0.04],
        [0.68, -0.10],
      ],
    ],
  },
  b: {
    w: 0.62,
    connectsLeft: true,
    connectsRight: true,
    strokes: [
      [
        [0.0, -0.10],
        [0.26, -0.58],
        [0.38, -0.96],
        [0.28, -1.0],
        [0.18, -0.74],
        [0.16, -0.12],
        [0.28, 0.0],
        [0.48, -0.12],
        [0.52, -0.36],
        [0.38, -0.44],
        [0.34, -0.26],
        [0.50, -0.20],
        [0.62, -0.14],
      ],
    ],
  },
  c: {
    w: 0.56,
    connectsLeft: true,
    connectsRight: true,
    strokes: [
      [
        [0.0, -0.10],
        [0.18, -0.42],
        [0.44, -0.52],
        [0.50, -0.42],
        [0.36, -0.52],
        [0.16, -0.38],
        [0.14, -0.08],
        [0.32, 0.0],
        [0.56, -0.10],
      ],
    ],
  },
  d: {
    w: 0.68,
    connectsLeft: true,
    connectsRight: true,
    strokes: [
      [
        [0.0, -0.10],
        [0.16, -0.46],
        [0.38, -0.54],
        [0.48, -0.38],
        [0.44, -0.08],
        [0.22, 0.0],
        [0.10, -0.18],
        [0.22, -0.48],
        [0.46, -0.50],
        [0.54, -0.98],
        [0.50, -0.50],
        [0.52, -0.04],
        [0.68, -0.10],
      ],
    ],
  },
  e: {
    w: 0.54,
    connectsLeft: true,
    connectsRight: true,
    strokes: [
      [
        [0.0, -0.10],
        [0.24, -0.24],
        [0.42, -0.44],
        [0.34, -0.54],
        [0.18, -0.42],
        [0.14, -0.12],
        [0.28, 0.0],
        [0.54, -0.10],
      ],
    ],
  },
  f: {
    w: 0.58,
    connectsLeft: true,
    connectsRight: true,
    strokes: [
      [
        [0.0, -0.10],
        [0.26, -0.60],
        [0.42, -0.96],
        [0.30, -1.0],
        [0.22, -0.66],
        [0.18, 0.24],
        [0.26, 0.34],
        [0.38, 0.16],
        [0.28, -0.08],
        [0.44, -0.12],
        [0.58, -0.10],
      ],
    ],
  },
  g: {
    w: 0.66,
    connectsLeft: true,
    connectsRight: true,
    strokes: [
      [
        [0.0, -0.10],
        [0.16, -0.46],
        [0.38, -0.54],
        [0.50, -0.38],
        [0.46, -0.08],
        [0.22, 0.0],
        [0.10, -0.18],
        [0.24, -0.48],
        [0.48, -0.50],
        [0.46, 0.24],
        [0.32, 0.36],
        [0.18, 0.22],
        [0.34, 0.0],
        [0.66, -0.10],
      ],
    ],
  },
  h: {
    w: 0.68,
    connectsLeft: true,
    connectsRight: true,
    strokes: [
      [
        [0.0, -0.10],
        [0.24, -0.58],
        [0.36, -0.96],
        [0.24, -1.0],
        [0.16, -0.64],
        [0.14, 0.0],
        [0.24, -0.38],
        [0.42, -0.52],
        [0.52, -0.36],
        [0.50, -0.04],
        [0.68, -0.10],
      ],
    ],
  },
  i: {
    w: 0.40,
    connectsLeft: true,
    connectsRight: true,
    strokes: [
      [
        [0.0, -0.10],
        [0.16, -0.32],
        [0.22, -0.52],
        [0.20, -0.06],
        [0.26, 0.0],
        [0.40, -0.10],
      ],
    ],
    accents: [
      [
        [0.22, -0.72],
        [0.25, -0.70],
      ],
    ],
  },
  j: {
    w: 0.44,
    connectsLeft: true,
    connectsRight: true,
    strokes: [
      [
        [0.0, -0.10],
        [0.20, -0.34],
        [0.28, -0.52],
        [0.26, 0.24],
        [0.16, 0.36],
        [0.06, 0.22],
        [0.24, -0.02],
        [0.44, -0.10],
      ],
    ],
    accents: [
      [
        [0.28, -0.72],
        [0.31, -0.70],
      ],
    ],
  },
  k: {
    w: 0.64,
    connectsLeft: true,
    connectsRight: true,
    strokes: [
      [
        [0.0, -0.10],
        [0.24, -0.60],
        [0.34, -0.96],
        [0.22, -1.0],
        [0.16, -0.62],
        [0.14, 0.0],
        [0.24, -0.36],
        [0.44, -0.50],
        [0.48, -0.36],
        [0.26, -0.24],
        [0.48, -0.04],
        [0.64, -0.10],
      ],
    ],
  },
  l: {
    w: 0.46,
    connectsLeft: true,
    connectsRight: true,
    strokes: [
      [
        [0.0, -0.10],
        [0.22, -0.54],
        [0.34, -0.95],
        [0.22, -1.0],
        [0.14, -0.66],
        [0.14, -0.08],
        [0.26, 0.0],
        [0.46, -0.10],
      ],
    ],
  },
  m: {
    w: 0.94,
    connectsLeft: true,
    connectsRight: true,
    strokes: [
      [
        [0.0, -0.10],
        [0.10, -0.46],
        [0.20, -0.52],
        [0.26, -0.02],
        [0.32, -0.42],
        [0.46, -0.52],
        [0.54, -0.02],
        [0.60, -0.42],
        [0.74, -0.52],
        [0.80, -0.04],
        [0.94, -0.10],
      ],
    ],
  },
  n: {
    w: 0.68,
    connectsLeft: true,
    connectsRight: true,
    strokes: [
      [
        [0.0, -0.10],
        [0.12, -0.46],
        [0.22, -0.52],
        [0.26, -0.02],
        [0.34, -0.42],
        [0.48, -0.52],
        [0.54, -0.04],
        [0.68, -0.10],
      ],
    ],
  },
  o: {
    w: 0.62,
    connectsLeft: true,
    connectsRight: true,
    strokes: [
      [
        [0.0, -0.10],
        [0.14, -0.42],
        [0.34, -0.54],
        [0.48, -0.36],
        [0.44, -0.06],
        [0.24, 0.0],
        [0.12, -0.22],
        [0.22, -0.48],
        [0.42, -0.48],
        [0.46, -0.32],
        [0.62, -0.26],
      ],
    ],
  },
  p: {
    w: 0.64,
    connectsLeft: true,
    connectsRight: true,
    strokes: [
      [
        [0.0, -0.10],
        [0.16, -0.52],
        [0.16, 0.34],
        [0.18, -0.34],
        [0.36, -0.52],
        [0.52, -0.36],
        [0.46, -0.06],
        [0.24, 0.0],
        [0.64, -0.10],
      ],
    ],
  },
  q: {
    w: 0.66,
    connectsLeft: true,
    connectsRight: true,
    strokes: [
      [
        [0.0, -0.10],
        [0.16, -0.46],
        [0.38, -0.54],
        [0.48, -0.36],
        [0.44, -0.06],
        [0.22, 0.0],
        [0.12, -0.22],
        [0.24, -0.48],
        [0.48, -0.50],
        [0.48, 0.34],
        [0.60, 0.16],
        [0.48, 0.0],
        [0.66, -0.10],
      ],
    ],
  },
  r: {
    w: 0.56,
    connectsLeft: true,
    connectsRight: true,
    strokes: [
      [
        [0.0, -0.10],
        [0.16, -0.44],
        [0.22, -0.54],
        [0.38, -0.48],
        [0.40, -0.06],
        [0.46, 0.0],
        [0.56, -0.10],
      ],
    ],
  },
  s: {
    w: 0.56,
    connectsLeft: true,
    connectsRight: true,
    strokes: [
      [
        [0.0, -0.10],
        [0.22, -0.44],
        [0.28, -0.54],
        [0.42, -0.30],
        [0.42, -0.06],
        [0.24, 0.0],
        [0.18, -0.10],
        [0.38, -0.04],
        [0.56, -0.10],
      ],
    ],
  },
  t: {
    w: 0.46,
    connectsLeft: true,
    connectsRight: true,
    strokes: [
      [
        [0.0, -0.10],
        [0.20, -0.52],
        [0.24, -0.84],
        [0.22, -0.06],
        [0.30, 0.0],
        [0.46, -0.10],
      ],
    ],
    accents: [
      [
        [0.08, -0.62],
        [0.40, -0.64],
      ],
    ],
  },
  u: {
    w: 0.66,
    connectsLeft: true,
    connectsRight: true,
    strokes: [
      [
        [0.0, -0.10],
        [0.14, -0.48],
        [0.16, -0.06],
        [0.30, 0.0],
        [0.48, -0.24],
        [0.50, -0.50],
        [0.50, -0.04],
        [0.66, -0.10],
      ],
    ],
  },
  v: {
    w: 0.62,
    connectsLeft: true,
    connectsRight: true,
    strokes: [
      [
        [0.0, -0.10],
        [0.14, -0.48],
        [0.26, -0.02],
        [0.44, -0.28],
        [0.48, -0.50],
        [0.50, -0.34],
        [0.62, -0.26],
      ],
    ],
  },
  w: {
    w: 0.86,
    connectsLeft: true,
    connectsRight: true,
    strokes: [
      [
        [0.0, -0.10],
        [0.12, -0.48],
        [0.22, -0.02],
        [0.40, -0.46],
        [0.52, -0.02],
        [0.72, -0.48],
        [0.74, -0.32],
        [0.86, -0.26],
      ],
    ],
  },
  x: {
    w: 0.58,
    connectsLeft: true,
    connectsRight: true,
    strokes: [
      [
        [0.0, -0.10],
        [0.18, -0.48],
        [0.36, -0.24],
        [0.44, -0.04],
        [0.58, -0.10],
      ],
    ],
    accents: [
      [
        [0.46, -0.50],
        [0.12, 0.0],
      ],
    ],
  },
  y: {
    w: 0.64,
    connectsLeft: true,
    connectsRight: true,
    strokes: [
      [
        [0.0, -0.10],
        [0.14, -0.48],
        [0.18, -0.04],
        [0.34, -0.04],
        [0.48, -0.50],
        [0.44, 0.26],
        [0.30, 0.36],
        [0.18, 0.22],
        [0.36, -0.02],
        [0.64, -0.10],
      ],
    ],
  },
  z: {
    w: 0.58,
    connectsLeft: true,
    connectsRight: true,
    strokes: [
      [
        [0.0, -0.10],
        [0.14, -0.48],
        [0.42, -0.50],
        [0.24, -0.16],
        [0.44, 0.14],
        [0.32, 0.34],
        [0.18, 0.22],
        [0.36, -0.02],
        [0.58, -0.10],
      ],
    ],
  },
  // Uppercase Brazilian school cursive (starts high, connects smoothly into lowercase!)
  A: {
    w: 0.88,
    connectsRight: true,
    strokes: [
      [
        [0.72, -0.84],
        [0.46, -1.0],
        [0.14, -0.72],
        [0.12, -0.16],
        [0.32, 0.0],
        [0.58, -0.20],
        [0.68, -0.60],
        [0.66, -0.04],
        [0.88, -0.10],
      ],
    ],
  },
  B: {
    w: 0.82,
    connectsRight: false,
    strokes: [
      [
        [0.14, -0.86],
        [0.22, -0.96],
        [0.22, 0.0],
        [0.24, -0.88],
        [0.56, -0.96],
        [0.68, -0.76],
        [0.42, -0.52],
        [0.72, -0.34],
        [0.66, -0.06],
        [0.38, 0.0],
        [0.26, -0.12],
      ],
    ],
  },
  C: {
    w: 0.78,
    connectsRight: true,
    strokes: [
      [
        [0.68, -0.84],
        [0.46, -1.0],
        [0.16, -0.74],
        [0.14, -0.18],
        [0.38, 0.0],
        [0.78, -0.10],
      ],
    ],
  },
  D: {
    w: 0.84,
    connectsRight: false,
    strokes: [
      [
        [0.26, -0.96],
        [0.24, -0.12],
        [0.10, -0.04],
        [0.22, -0.14],
        [0.54, 0.0],
        [0.76, -0.26],
        [0.76, -0.76],
        [0.48, -0.98],
        [0.22, -0.90],
      ],
    ],
  },
  E: {
    w: 0.76,
    connectsRight: true,
    strokes: [
      [
        [0.64, -0.86],
        [0.42, -1.0],
        [0.18, -0.80],
        [0.28, -0.52],
        [0.48, -0.52],
        [0.24, -0.48],
        [0.14, -0.18],
        [0.38, 0.0],
        [0.76, -0.10],
      ],
    ],
  },
  F: {
    w: 0.76,
    connectsRight: false,
    strokes: [
      [
        [0.14, -0.86],
        [0.44, -0.96],
        [0.72, -0.92],
      ],
      [
        [0.42, -0.94],
        [0.34, -0.10],
        [0.14, 0.0],
      ],
      [
        [0.22, -0.48],
        [0.56, -0.48],
      ],
    ],
  },
  G: {
    w: 0.84,
    connectsRight: true,
    strokes: [
      [
        [0.66, -0.84],
        [0.44, -1.0],
        [0.16, -0.72],
        [0.14, -0.16],
        [0.38, 0.0],
        [0.64, -0.18],
        [0.64, -0.44],
        [0.62, 0.24],
        [0.44, 0.34],
        [0.32, 0.16],
        [0.58, -0.06],
        [0.84, -0.10],
      ],
    ],
  },
  H: {
    w: 0.88,
    connectsRight: true,
    strokes: [
      [
        [0.10, -0.86],
        [0.24, -0.96],
        [0.20, 0.0],
      ],
      [
        [0.64, -0.96],
        [0.60, -0.04],
        [0.88, -0.10],
      ],
      [
        [0.16, -0.46],
        [0.66, -0.50],
      ],
    ],
  },
  I: {
    w: 0.62,
    connectsRight: false,
    strokes: [
      [
        [0.16, -0.84],
        [0.42, -0.96],
        [0.48, -0.88],
        [0.38, -0.10],
        [0.20, 0.0],
        [0.08, -0.10],
      ],
    ],
  },
  J: {
    w: 0.64,
    connectsRight: true,
    strokes: [
      [
        [0.22, -0.84],
        [0.48, -0.96],
        [0.44, 0.24],
        [0.28, 0.34],
        [0.16, 0.18],
        [0.38, -0.04],
        [0.64, -0.10],
      ],
    ],
  },
  K: {
    w: 0.82,
    connectsRight: true,
    strokes: [
      [
        [0.12, -0.88],
        [0.24, -0.96],
        [0.20, 0.0],
      ],
      [
        [0.68, -0.94],
        [0.24, -0.46],
        [0.60, -0.04],
        [0.82, -0.10],
      ],
    ],
  },
  L: {
    w: 0.78,
    connectsRight: true,
    strokes: [
      [
        [0.20, -0.74],
        [0.44, -0.96],
        [0.54, -0.84],
        [0.34, -0.46],
        [0.18, -0.04],
        [0.34, -0.12],
        [0.54, 0.0],
        [0.78, -0.10],
      ],
    ],
  },
  M: {
    w: 1.08,
    connectsRight: true,
    strokes: [
      [
        [0.08, -0.86],
        [0.20, -0.96],
        [0.22, 0.0],
        [0.28, -0.78],
        [0.46, -0.96],
        [0.56, -0.02],
        [0.62, -0.78],
        [0.80, -0.96],
        [0.90, -0.04],
        [1.08, -0.10],
      ],
    ],
  },
  N: {
    w: 0.86,
    connectsRight: true,
    strokes: [
      [
        [0.08, -0.86],
        [0.22, -0.96],
        [0.22, 0.0],
        [0.28, -0.78],
        [0.52, -0.96],
        [0.66, -0.04],
        [0.86, -0.10],
      ],
    ],
  },
  O: {
    w: 0.82,
    connectsRight: false,
    strokes: [
      [
        [0.50, -0.98],
        [0.20, -0.76],
        [0.14, -0.24],
        [0.38, 0.0],
        [0.68, -0.22],
        [0.72, -0.74],
        [0.48, -0.98],
      ],
    ],
  },
  P: {
    w: 0.78,
    connectsRight: false,
    strokes: [
      [
        [0.12, -0.86],
        [0.24, -0.96],
        [0.20, 0.0],
        [0.24, -0.86],
        [0.58, -0.96],
        [0.70, -0.68],
        [0.54, -0.44],
        [0.22, -0.44],
      ],
    ],
  },
  Q: {
    w: 0.84,
    connectsRight: true,
    strokes: [
      [
        [0.50, -0.98],
        [0.18, -0.76],
        [0.14, -0.22],
        [0.38, 0.0],
        [0.68, -0.22],
        [0.72, -0.76],
        [0.48, -0.98],
      ],
      [
        [0.44, -0.22],
        [0.68, 0.0],
        [0.84, -0.10],
      ],
    ],
  },
  R: {
    w: 0.84,
    connectsRight: true,
    strokes: [
      [
        [0.12, -0.86],
        [0.24, -0.96],
        [0.20, 0.0],
        [0.24, -0.86],
        [0.58, -0.96],
        [0.68, -0.68],
        [0.46, -0.46],
        [0.26, -0.44],
        [0.62, -0.04],
        [0.84, -0.10],
      ],
    ],
  },
  S: {
    w: 0.76,
    connectsRight: false,
    strokes: [
      [
        [0.62, -0.84],
        [0.42, -0.98],
        [0.18, -0.80],
        [0.28, -0.56],
        [0.62, -0.36],
        [0.62, -0.08],
        [0.34, 0.0],
        [0.12, -0.14],
      ],
    ],
  },
  T: {
    w: 0.76,
    connectsRight: false,
    strokes: [
      [
        [0.10, -0.88],
        [0.42, -0.96],
        [0.72, -0.92],
      ],
      [
        [0.42, -0.94],
        [0.36, -0.08],
        [0.18, 0.0],
      ],
    ],
  },
  U: {
    w: 0.86,
    connectsRight: true,
    strokes: [
      [
        [0.10, -0.86],
        [0.22, -0.96],
        [0.20, -0.18],
        [0.38, 0.0],
        [0.64, -0.24],
        [0.68, -0.94],
        [0.66, -0.04],
        [0.86, -0.10],
      ],
    ],
  },
  V: {
    w: 0.82,
    connectsRight: false,
    strokes: [
      [
        [0.10, -0.88],
        [0.22, -0.96],
        [0.42, 0.0],
        [0.72, -0.96],
      ],
    ],
  },
  W: {
    w: 1.06,
    connectsRight: false,
    strokes: [
      [
        [0.08, -0.94],
        [0.28, 0.0],
        [0.52, -0.78],
        [0.74, 0.0],
        [0.98, -0.94],
      ],
    ],
  },
  X: {
    w: 0.78,
    connectsRight: false,
    strokes: [
      [
        [0.16, -0.94],
        [0.66, 0.0],
      ],
      [
        [0.66, -0.94],
        [0.16, 0.0],
      ],
    ],
  },
  Y: {
    w: 0.82,
    connectsRight: true,
    strokes: [
      [
        [0.12, -0.88],
        [0.24, -0.96],
        [0.26, -0.34],
        [0.46, -0.24],
        [0.66, -0.94],
        [0.60, 0.24],
        [0.42, 0.34],
        [0.28, 0.18],
        [0.54, -0.04],
        [0.82, -0.10],
      ],
    ],
  },
  Z: {
    w: 0.78,
    connectsRight: true,
    strokes: [
      [
        [0.14, -0.90],
        [0.66, -0.94],
        [0.16, 0.0],
        [0.62, 0.0],
        [0.78, -0.10],
      ],
    ],
  },
  // Digits & Punctuation
  '0': {
    w: 0.64,
    strokes: [
      [
        [0.32, -0.92],
        [0.12, -0.68],
        [0.12, -0.22],
        [0.32, 0.0],
        [0.52, -0.22],
        [0.52, -0.68],
        [0.32, -0.92],
      ],
    ],
  },
  '1': {
    w: 0.46,
    strokes: [
      [
        [0.12, -0.72],
        [0.30, -0.92],
        [0.30, 0.0],
      ],
    ],
  },
  '2': {
    w: 0.62,
    strokes: [
      [
        [0.12, -0.74],
        [0.32, -0.92],
        [0.52, -0.74],
        [0.46, -0.48],
        [0.12, 0.0],
        [0.54, 0.0],
      ],
    ],
  },
  '3': {
    w: 0.62,
    strokes: [
      [
        [0.14, -0.82],
        [0.34, -0.92],
        [0.50, -0.74],
        [0.30, -0.48],
        [0.52, -0.24],
        [0.34, 0.0],
        [0.12, -0.10],
      ],
    ],
  },
  '4': {
    w: 0.64,
    strokes: [
      [
        [0.44, 0.0],
        [0.44, -0.92],
        [0.10, -0.32],
        [0.56, -0.32],
      ],
    ],
  },
  '5': {
    w: 0.62,
    strokes: [
      [
        [0.50, -0.92],
        [0.16, -0.92],
        [0.14, -0.52],
        [0.38, -0.56],
        [0.52, -0.28],
        [0.34, 0.0],
        [0.12, -0.08],
      ],
    ],
  },
  '6': {
    w: 0.62,
    strokes: [
      [
        [0.48, -0.86],
        [0.24, -0.90],
        [0.12, -0.46],
        [0.18, -0.06],
        [0.42, 0.0],
        [0.52, -0.26],
        [0.36, -0.48],
        [0.14, -0.34],
      ],
    ],
  },
  '7': {
    w: 0.60,
    strokes: [
      [
        [0.12, -0.92],
        [0.52, -0.92],
        [0.24, 0.0],
      ],
    ],
  },
  '8': {
    w: 0.62,
    strokes: [
      [
        [0.32, -0.48],
        [0.14, -0.72],
        [0.32, -0.92],
        [0.50, -0.72],
        [0.32, -0.48],
        [0.12, -0.22],
        [0.32, 0.0],
        [0.52, -0.22],
        [0.32, -0.48],
      ],
    ],
  },
  '9': {
    w: 0.62,
    strokes: [
      [
        [0.50, -0.62],
        [0.30, -0.46],
        [0.12, -0.66],
        [0.30, -0.92],
        [0.50, -0.72],
        [0.48, -0.18],
        [0.28, 0.0],
        [0.14, -0.08],
      ],
    ],
  },
  '!': {
    w: 0.34,
    strokes: [
      [
        [0.18, -0.92],
        [0.18, -0.22],
      ],
    ],
    accents: [
      [
        [0.18, -0.04],
        [0.20, 0.0],
      ],
    ],
  },
  '?': {
    w: 0.54,
    strokes: [
      [
        [0.12, -0.76],
        [0.28, -0.92],
        [0.46, -0.76],
        [0.28, -0.46],
        [0.28, -0.24],
      ],
    ],
    accents: [
      [
        [0.28, -0.04],
        [0.30, 0.0],
      ],
    ],
  },
  '.': {
    w: 0.28,
    strokes: [
      [
        [0.12, -0.04],
        [0.15, 0.0],
      ],
    ],
  },
  ',': {
    w: 0.30,
    strokes: [
      [
        [0.16, -0.06],
        [0.10, 0.14],
      ],
    ],
  },
  ':': {
    w: 0.30,
    strokes: [
      [
        [0.14, -0.46],
        [0.16, -0.43],
      ],
    ],
    accents: [
      [
        [0.14, -0.04],
        [0.16, 0.0],
      ],
    ],
  },
  '-': {
    w: 0.44,
    strokes: [
      [
        [0.10, -0.34],
        [0.34, -0.34],
      ],
    ],
  },
};

/**
 * Decomposes Portuguese accented characters (á, é, í, ó, ú, ã, õ, â, ê, ô, à, ü, ç)
 * into their base single-line letter + diacritic strokes!
 */
export function resolveSingleLineGlyph(ch: string): {
  glyph: SingleLineGlyph;
  extraDiacritics: Array<Array<[number, number]>>;
} | null {
  const accentMap: Record<
    string,
    { base: string; mark: 'acute' | 'grave' | 'circumflex' | 'tilde' | 'umlaut' | 'cedilla' }
  > = {
    á: { base: 'a', mark: 'acute' },
    é: { base: 'e', mark: 'acute' },
    í: { base: 'i', mark: 'acute' },
    ó: { base: 'o', mark: 'acute' },
    ú: { base: 'u', mark: 'acute' },
    Á: { base: 'A', mark: 'acute' },
    É: { base: 'E', mark: 'acute' },
    Í: { base: 'I', mark: 'acute' },
    Ó: { base: 'O', mark: 'acute' },
    Ú: { base: 'U', mark: 'acute' },
    à: { base: 'a', mark: 'grave' },
    À: { base: 'A', mark: 'grave' },
    â: { base: 'a', mark: 'circumflex' },
    ê: { base: 'e', mark: 'circumflex' },
    ô: { base: 'o', mark: 'circumflex' },
    Â: { base: 'A', mark: 'circumflex' },
    Ê: { base: 'E', mark: 'circumflex' },
    Ô: { base: 'O', mark: 'circumflex' },
    ã: { base: 'a', mark: 'tilde' },
    õ: { base: 'o', mark: 'tilde' },
    Ã: { base: 'A', mark: 'tilde' },
    Õ: { base: 'O', mark: 'tilde' },
    ü: { base: 'u', mark: 'umlaut' },
    Ü: { base: 'U', mark: 'umlaut' },
    ç: { base: 'c', mark: 'cedilla' },
    Ç: { base: 'C', mark: 'cedilla' },
  };

  const mapped = accentMap[ch];
  const baseChar = mapped ? mapped.base : ch;
  const glyph = CURSIVE_GLYPHS[baseChar] || CURSIVE_GLYPHS[baseChar.toLowerCase()];
  if (!glyph) return null;

  const isUpper = baseChar === baseChar.toUpperCase() && baseChar !== baseChar.toLowerCase();
  const topY = isUpper ? -1.16 : -0.74;
  const midX = glyph.w * 0.45;
  const extraDiacritics: Array<Array<[number, number]>> = [];

  if (mapped) {
    if (mapped.mark === 'acute') {
      extraDiacritics.push([
        [midX - 0.04, topY + 0.08],
        [midX + 0.14, topY - 0.10],
      ]);
    } else if (mapped.mark === 'grave') {
      extraDiacritics.push([
        [midX - 0.12, topY - 0.10],
        [midX + 0.06, topY + 0.08],
      ]);
    } else if (mapped.mark === 'circumflex') {
      extraDiacritics.push([
        [midX - 0.14, topY + 0.06],
        [midX, topY - 0.10],
        [midX + 0.14, topY + 0.06],
      ]);
    } else if (mapped.mark === 'tilde') {
      extraDiacritics.push([
        [midX - 0.16, topY + 0.04],
        [midX - 0.05, topY - 0.06],
        [midX + 0.06, topY + 0.04],
        [midX + 0.17, topY - 0.06],
      ]);
    } else if (mapped.mark === 'umlaut') {
      extraDiacritics.push([
        [midX - 0.10, topY],
        [midX - 0.08, topY + 0.02],
      ]);
      extraDiacritics.push([
        [midX + 0.08, topY],
        [midX + 0.10, topY + 0.02],
      ]);
    } else if (mapped.mark === 'cedilla') {
      extraDiacritics.push([
        [midX, 0.0],
        [midX - 0.04, 0.12],
        [midX + 0.06, 0.18],
        [midX - 0.06, 0.24],
      ]);
    }
  }

  return { glyph, extraDiacritics };
}

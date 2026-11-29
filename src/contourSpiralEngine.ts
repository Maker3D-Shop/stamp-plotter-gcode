import { Point2D, Polyline } from './types';

function dist(a: Point2D, b: Point2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/**
 * Signed area of a polygon (positive = CW in Y-down, negative = CCW in Y-down)
 */
function polygonSignedArea(poly: Point2D[]): number {
  let area = 0;
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const p1 = poly[i];
    const p2 = poly[(i + 1) % n];
    area += p1.x * p2.y - p2.x * p1.y;
  }
  return area * 0.5;
}

/**
 * Point-in-polygon test using even-odd ray casting across all contours of a glyph
 */
function isPointInsideEvenOdd(pt: Point2D, contours: Point2D[][]): boolean {
  let inside = false;
  for (const poly of contours) {
    const n = poly.length;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const xi = poly[i].x, yi = poly[i].y;
      const xj = poly[j].x, yj = poly[j].y;
      const intersect =
        yi > pt.y !== yj > pt.y &&
        pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-12) + xi;
      if (intersect) inside = !inside;
    }
  }
  return inside;
}

/**
 * Minimum distance from a point `pt` to any edge of `contours`
 */
function distToContourBoundary(pt: Point2D, contours: Point2D[][]): number {
  let minD = Infinity;
  for (const poly of contours) {
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % n];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const lenSq = dx * dx + dy * dy;
      let t = 0;
      if (lenSq > 1e-12) {
        t = Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / lenSq));
      }
      const projX = a.x + t * dx;
      const projY = a.y + t * dy;
      const d = Math.hypot(pt.x - projX, pt.y - projY);
      if (d < minD) minD = d;
    }
  }
  return minD;
}

/**
 * Offsets a single closed polygon ring inward (into the filled ink region of the glyph)
 * by `insetMm` using miter-limited vertex bisectors, and filters/clips vertices that cross the medial axis.
 */
function offsetContourInward(
  ring: Point2D[],
  allGlyphContours: Point2D[][],
  insetMm: number
): Point2D[] {
  if (insetMm <= 1e-4 || ring.length < 3) return ring;

  const area = polygonSignedArea(ring);
  const sign = area >= 0 ? 1 : -1; // For CW in Y-down, inward left normal is (-dy, dx) * sign

  // Subdivide long straight edges first so the medial-axis filter can cleanly trim narrow corners (like V, A, M, 7)
  const dense: Point2D[] = [];
  const maxSegLen = 0.14;
  for (let i = 0; i < ring.length; i++) {
    const p1 = ring[i];
    const p2 = ring[(i + 1) % ring.length];
    dense.push(p1);
    const d = dist(p1, p2);
    if (d > maxSegLen) {
      const steps = Math.ceil(d / maxSegLen);
      for (let s = 1; s < steps; s++) {
        const t = s / steps;
        dense.push({
          x: p1.x + (p2.x - p1.x) * t,
          y: p1.y + (p2.y - p1.y) * t,
        });
      }
    }
  }

  const n = dense.length;
  const candidatePts: Point2D[] = [];

  for (let i = 0; i < n; i++) {
    const prev = dense[(i - 1 + n) % n];
    const curr = dense[i];
    const next = dense[(i + 1) % n];

    const dx1 = curr.x - prev.x;
    const dy1 = curr.y - prev.y;
    const l1 = Math.hypot(dx1, dy1) || 1;
    const n1x = (-dy1 / l1) * sign;
    const n1y = (dx1 / l1) * sign;

    const dx2 = next.x - curr.x;
    const dy2 = next.y - curr.y;
    const l2 = Math.hypot(dx2, dy2) || 1;
    const n2x = (-dy2 / l2) * sign;
    const n2y = (dx2 / l2) * sign;

    let bx = n1x + n2x;
    let by = n1y + n2y;
    const bLen = Math.hypot(bx, by);
    if (bLen < 1e-6) {
      bx = n1x;
      by = n1y;
    } else {
      bx /= bLen;
      by /= bLen;
    }

    const cosHalf = bx * n1x + by * n1y;
    const miter = Math.min(2.2, 1 / Math.max(0.35, Math.abs(cosHalf)));
    const candidate = {
      x: curr.x + bx * insetMm * miter,
      y: curr.y + by * insetMm * miter,
    };

    // Check if candidate is still inside the ink region AND at least (insetMm * 0.72) away from all boundaries
    if (
      isPointInsideEvenOdd(candidate, allGlyphContours) &&
      distToContourBoundary(candidate, allGlyphContours) >= insetMm * 0.70
    ) {
      candidatePts.push(candidate);
    }
  }

  return candidatePts;
}

/**
 * Thins a glyph's contours inward by `thinningMm` so the pen tip thickness doesn't make letters look bloated.
 */
export function applyGlyphThinning(
  glyphContours: Point2D[][],
  thinningMm: number
): Point2D[][] {
  if (thinningMm <= 0.005) return glyphContours;
  const out: Point2D[][] = [];
  for (const ring of glyphContours) {
    const insetRing = offsetContourInward(ring, glyphContours, thinningMm);
    if (insetRing.length >= 3) {
      out.push(insetRing);
    } else {
      out.push(ring);
    }
  }
  return out;
}

/**
 * Generates a SINGLE CONTINUOUS SPIRAL CONTOUR-OFFSET PATH per letter/glyph!
 * - For a 'V', it draws the outer V contour, then steps inward by `spacingMm` without lifting the pen
 *   and draws smaller and smaller V contours until the letter is completely filled.
 * - For letters with holes ('O', 'P', 'a', '0', '6', '8', '9'), it spirals the outer contour inward AND
 *   spirals the inner hole contour outward, connecting them smoothly so the letter is drawn in one continuous stroke (or minimal travel) without crossing the hole!
 */
export function generateContinuousContourSpiralForGlyph(
  glyphContours: Point2D[][],
  spacingMm: number,
  thinningMm: number
): Polyline[] {
  const baseContours = applyGlyphThinning(glyphContours, thinningMm);
  if (baseContours.length === 0) return [];

  const stepMm = Math.max(0.10, spacingMm);
  const maxPasses = 12;

  // Build concentric shells for each contour ring in this glyph
  const shellsByRing: Point2D[][][] = baseContours.map((ring) => {
    const ringShells: Point2D[][] = [ring];
    for (let pass = 1; pass <= maxPasses; pass++) {
      const insetDist = pass * stepMm;
      const nextRing = offsetContourInward(ring, baseContours, insetDist);
      if (nextRing.length < 3) break;
      ringShells.push(nextRing);
    }
    return ringShells;
  });

  // Stitch each ring's concentric shells into a SINGLE continuous spiral polyline (pen stays down the entire time!)
  const resultPolylines: Polyline[] = [];

  for (const ringShells of shellsByRing) {
    const spiralPts: Point2D[] = [];

    for (let s = 0; s < ringShells.length; s++) {
      const shell = ringShells[s];
      if (shell.length < 2) continue;

      if (spiralPts.length === 0) {
        // Start at first vertex of outermost contour and close the loop back to shell[0]
        for (const pt of shell) spiralPts.push({ ...pt });
        spiralPts.push({ ...shell[0] });
      } else {
        // Find the vertex on `shell` closest to the current pen tip (`lastPt`)
        const lastPt = spiralPts[spiralPts.length - 1];
        let bestIdx = 0;
        let bestD = Infinity;
        for (let i = 0; i < shell.length; i++) {
          const d = dist(lastPt, shell[i]);
          if (d < bestD) {
            bestD = d;
            bestIdx = i;
          }
        }

        // If the step to the next inner shell is short (within 4 * stepMm), keep the pen DOWN and spiral continuously!
        if (bestD <= stepMm * 4.5) {
          for (let k = 0; k < shell.length; k++) {
            const pt = shell[(bestIdx + k) % shell.length];
            spiralPts.push({ ...pt });
          }
          spiralPts.push({ ...shell[bestIdx] });
        } else {
          // Flush current continuous spiral and start a new stroke for disconnected pocket
          resultPolylines.push({
            points: [...spiralPts],
            closed: false,
            kind: 'contour',
          });
          spiralPts.length = 0;
          for (const pt of shell) spiralPts.push({ ...pt });
          spiralPts.push({ ...shell[0] });
        }
      }
    }

    if (spiralPts.length >= 2) {
      resultPolylines.push({
        points: spiralPts,
        closed: false,
        kind: 'contour',
      });
    }
  }

  return resultPolylines;
}

/**
 * Generates a single continuous Archimedean spiral from r=maxRadius down to r=0.0
 * so the two terminal dots (-OH and -NH2) of the serotonin molecule are 100% solid with NO hole in the middle!
 */
export function makeSolidSpiralDotPolyline(
  cx: number,
  cy: number,
  maxRadiusMm: number,
  pitchMm = 0.14
): Polyline {
  const pts: Point2D[] = [];
  // 1. Outer circle perimeter first for a crisp round edge
  const outerSegs = 20;
  for (let i = 0; i <= outerSegs; i++) {
    const ang = (i / outerSegs) * Math.PI * 2;
    pts.push({
      x: cx + Math.cos(ang) * maxRadiusMm,
      y: cy + Math.sin(ang) * maxRadiusMm,
    });
  }

  // 2. Continuous inward spiral from maxRadiusMm all the way to the exact center (r = 0)
  const turns = Math.max(2.5, maxRadiusMm / Math.max(0.08, pitchMm));
  const totalSteps = Math.ceil(turns * 18);
  for (let i = 1; i <= totalSteps; i++) {
    const t = i / totalSteps;
    const r = maxRadiusMm * (1 - t);
    const ang = t * turns * Math.PI * 2;
    pts.push({
      x: cx + Math.cos(ang) * r,
      y: cy + Math.sin(ang) * r,
    });
  }

  // Exact center point to guarantee zero hole
  pts.push({ x: cx, y: cy });

  return {
    points: pts,
    closed: false,
    kind: 'molecule',
    group: 'molecule',
  };
}

/**
 * Computes a deterministic organic rubber-stamp Z-pressure wave offset (`zOffset >= 0`) at plotter coordinates (x, y).
 * Instead of lifting the pen off the paper (`G0 Z5`), this slightly raises Z by `0.00 .. stampZVariationMm`
 * in organic zones across the stamp, reproducing authentic rubber-stamp ink pressure variation!
 */
export function computeStampPressureZOffset(
  xMm: number,
  yMm: number,
  maxVariationMm: number
): number {
  if (maxVariationMm <= 0.001) return 0;
  // Multi-frequency spatial Perlin-like sine wave across the stamp area
  const w1 = Math.sin(xMm * 0.42 + yMm * 0.31);
  const w2 = Math.cos(xMm * 0.85 - yMm * 0.67);
  const w3 = Math.sin((xMm + yMm) * 1.35);
  // Normalize to 0..1 with emphasis on occasional light-pressure zones
  const raw = (w1 * 0.45 + w2 * 0.35 + w3 * 0.2 + 1) * 0.5;
  const shaped = Math.pow(Math.max(0, Math.min(1, raw)), 1.8);
  return Number((shaped * maxVariationMm).toFixed(3));
}

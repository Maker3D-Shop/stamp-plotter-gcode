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
export function isPointInsideEvenOdd(pt: Point2D, contours: Point2D[][]): boolean {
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
 * Checks if two segments (a1->a2) and (b1->b2) properly intersect
 */
function segmentsIntersect(a1: Point2D, a2: Point2D, b1: Point2D, b2: Point2D): boolean {
  const ccw = (p1: Point2D, p2: Point2D, p3: Point2D) =>
    (p3.y - p1.y) * (p2.x - p1.x) - (p2.y - p1.y) * (p3.x - p1.x);
  const d1 = ccw(b1, b2, a1);
  const d2 = ccw(b1, b2, a2);
  const d3 = ccw(a1, a2, b1);
  const d4 = ccw(a1, a2, b2);
  if (((d1 > 1e-7 && d2 < -1e-7) || (d1 < -1e-7 && d2 > 1e-7)) &&
      ((d3 > 1e-7 && d4 < -1e-7) || (d3 < -1e-7 && d4 > 1e-7))) {
    return true;
  }
  return false;
}

/**
 * Verifies if the straight line segment `p1 -> p2` stays 100% INSIDE the filled ink area of the glyph
 * without crossing any outer boundary or inner hole boundary!
 */
function isSegmentStrictlyInsideGlyph(
  p1: Point2D,
  p2: Point2D,
  glyphContours: Point2D[][],
  minClearanceMm = 0.02
): boolean {
  const len = dist(p1, p2);
  if (len < 1e-5) return true;

  // 1. Check intersection against every contour edge
  for (const poly of glyphContours) {
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      const e1 = poly[i];
      const e2 = poly[(i + 1) % n];
      if (segmentsIntersect(p1, p2, e1, e2)) {
        return false;
      }
    }
  }

  // 2. Sample points along the segment (including midpoint) and verify even-odd inside + clearance
  const samples = Math.max(3, Math.ceil(len / 0.08));
  for (let s = 1; s < samples; s++) {
    const t = s / samples;
    const mid = {
      x: p1.x + (p2.x - p1.x) * t,
      y: p1.y + (p2.y - p1.y) * t,
    };
    if (!isPointInsideEvenOdd(mid, glyphContours)) {
      return false;
    }
    if (minClearanceMm > 0 && distToContourBoundary(mid, glyphContours) < minClearanceMm) {
      return false;
    }
  }

  return true;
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
 * Offsets a closed polygon ring inward into the filled ink region of the glyph by `insetMm`.
 * IMPORTANT: When an inner offset pinches off a narrow neck (like the middle stem of '2', 'S', '5', '7'),
 * the surviving vertices split into multiple disconnected runs/islands.
 * Instead of connecting disconnected runs with a straight line across the middle of the letter,
 * this function returns each contiguous valid sub-path (or closed sub-island) separately,
 * and validates every segment with `isSegmentStrictlyInsideGlyph`!
 */
function offsetContourInwardSafe(
  ring: Point2D[],
  allGlyphContours: Point2D[][],
  insetMm: number
): Array<{ points: Point2D[]; closed: boolean }> {
  if (insetMm <= 1e-4 || ring.length < 3) {
    return [{ points: ring, closed: true }];
  }

  const area = polygonSignedArea(ring);
  const sign = area >= 0 ? 1 : -1;

  // Subdivide ring into fine steps (~0.10 mm) so normals and medial-axis filtering are accurate
  const dense: Point2D[] = [];
  const maxSegLen = 0.10;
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
  const shiftedPts: Array<Point2D | null> = new Array(n).fill(null);
  const reqClearance = insetMm * 0.78;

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
    const miter = Math.min(1.65, 1 / Math.max(0.45, Math.abs(cosHalf)));
    const candidate = {
      x: curr.x + bx * insetMm * miter,
      y: curr.y + by * insetMm * miter,
    };

    if (
      isPointInsideEvenOdd(candidate, allGlyphContours) &&
      distToContourBoundary(candidate, allGlyphContours) >= reqClearance
    ) {
      shiftedPts[i] = candidate;
    }
  }

  // Group contiguous non-null points AND break whenever the segment between two consecutive points
  // either jumps too far (> 0.45 mm) or leaves the glyph ink region!
  const validCount = shiftedPts.filter((p) => p !== null).length;
  if (validCount < 2) return [];

  // If all points are valid, check if the entire loop stays inside
  const segmentsOut: Array<{ points: Point2D[]; closed: boolean }> = [];

  // Find a null gap to start scanning so wrap-around contiguous runs aren't split unnecessarily
  let startIdx = 0;
  for (let i = 0; i < n; i++) {
    if (shiftedPts[i] === null) {
      startIdx = (i + 1) % n;
      break;
    }
  }

  let currentRun: Point2D[] = [];
  const flushRun = () => {
    if (currentRun.length >= 2) {
      // Check if first and last point of this run can safely close inside the glyph
      const first = currentRun[0];
      const last = currentRun[currentRun.length - 1];
      const canClose =
        currentRun.length >= 4 &&
        dist(first, last) <= 0.40 &&
        isSegmentStrictlyInsideGlyph(last, first, allGlyphContours, reqClearance * 0.5);
      segmentsOut.push({
        points: currentRun,
        closed: canClose,
      });
    }
    currentRun = [];
  };

  for (let step = 0; step < n; step++) {
    const idx = (startIdx + step) % n;
    const pt = shiftedPts[idx];
    if (!pt) {
      flushRun();
      continue;
    }

    if (currentRun.length === 0) {
      currentRun.push(pt);
    } else {
      const prevPt = currentRun[currentRun.length - 1];
      const d = dist(prevPt, pt);
      // Never draw a long jump or any segment that crosses outside the letter's ink!
      if (
        d <= 0.45 &&
        isSegmentStrictlyInsideGlyph(prevPt, pt, allGlyphContours, reqClearance * 0.5)
      ) {
        if (d > 1e-4) {
          currentRun.push(pt);
        }
      } else {
        flushRun();
        currentRun.push(pt);
      }
    }
  }
  flushRun();

  return segmentsOut;
}

/**
 * Thins a glyph's outer/inner contours inward by `thinningMm` so the physical pen tip thickness
 * doesn't make letters look bloated.
 * Uses a gentle, topology-preserving offset that keeps each contour ring intact.
 */
export function applyGlyphThinning(
  glyphContours: Point2D[][],
  thinningMm: number
): Point2D[][] {
  if (thinningMm <= 0.005) return glyphContours;
  const out: Point2D[][] = [];

  for (const ring of glyphContours) {
    const subPaths = offsetContourInwardSafe(ring, glyphContours, thinningMm);
    // If thinning preserved a single closed loop, use it; otherwise use a lighter thinning so outer contour never breaks
    const mainClosed = subPaths.find((s) => s.closed && s.points.length >= 3);
    if (mainClosed && subPaths.length === 1) {
      out.push(mainClosed.points);
    } else {
      const halfSub = offsetContourInwardSafe(ring, glyphContours, thinningMm * 0.5);
      const halfClosed = halfSub.find((s) => s.closed && s.points.length >= 3);
      out.push(halfClosed && halfSub.length === 1 ? halfClosed.points : ring);
    }
  }
  return out;
}

/**
 * Generates CONCENTRIC CONTOUR-OFFSET PATHS per letter/glyph!
 * - Every segment and every transition bridge between concentric shells is strictly checked
 *   with `isSegmentStrictlyInsideGlyph` so it NEVER draws a line across the empty middle of '2', 'S', '0', '6', '8', 'P', 'O', 'a'!
 * - Whenever the pen can step from an outer contour to the next inner contour via a short bridge (`<= 2.5 * stepMm`)
 *   that stays 100% inside the letter's ink, it keeps the pen DOWN continuously.
 * - When an inner contour splits into disconnected pockets (e.g. top arch and bottom bar of '2'),
 *   it lifts the pen cleanly instead of dragging a line across the middle of the '2'!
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

  // Collect all valid contour pieces for this glyph:
  // Start with the base outer/inner contours, then add inward concentric offset pieces
  const allPieces: Array<{ points: Point2D[]; closed: boolean }> = [];

  for (const ring of baseContours) {
    if (ring.length >= 3) {
      allPieces.push({ points: [...ring], closed: true });
    }
  }

  for (let pass = 1; pass <= maxPasses; pass++) {
    const insetDist = pass * stepMm;
    let addedInPass = 0;
    for (const ring of baseContours) {
      const subPieces = offsetContourInwardSafe(ring, baseContours, insetDist);
      for (const piece of subPieces) {
        if (piece.points.length >= 2) {
          allPieces.push(piece);
          addedInPass++;
        }
      }
    }
    if (addedInPass === 0) break;
  }

  if (allPieces.length === 0) return [];

  // Convert each piece into an explicit point sequence (closing closed loops back to points[0])
  // and chain them within this glyph:
  // If the bridge from current pen tip to the next piece's start/entry is short AND strictly inside the glyph ink,
  // stitch them into the SAME continuous polyline without lifting the pen!
  // Otherwise, finish the current stroke and start a new stroke (still inside the same letter before moving to the next letter).
  const remaining = allPieces.map((p) => ({
    points: [...p.points],
    closed: p.closed,
  }));

  const glyphPolylines: Polyline[] = [];
  let activeStroke: Point2D[] = [];

  const appendPieceToActive = (
    piece: { points: Point2D[]; closed: boolean },
    entryIndex: number,
    reverseOpen: boolean
  ) => {
    if (piece.closed) {
      const len = piece.points.length;
      for (let k = 0; k < len; k++) {
        activeStroke.push({ ...piece.points[(entryIndex + k) % len] });
      }
      activeStroke.push({ ...piece.points[entryIndex % len] });
    } else {
      const pts = reverseOpen ? [...piece.points].reverse() : piece.points;
      for (const pt of pts) {
        activeStroke.push({ ...pt });
      }
    }
  };

  // Start with the first (outermost) contour of the letter
  const firstPiece = remaining.shift()!;
  appendPieceToActive(firstPiece, 0, false);

  while (remaining.length > 0) {
    const currTip = activeStroke[activeStroke.length - 1];

    let bestPieceIdx = -1;
    let bestEntryIdx = 0;
    let bestReverse = false;
    let bestDist = Infinity;

    for (let i = 0; i < remaining.length; i++) {
      const cand = remaining[i];
      if (cand.closed) {
        // We can enter a closed contour loop at ANY of its vertices
        for (let v = 0; v < cand.points.length; v++) {
          const d = dist(currTip, cand.points[v]);
          if (d < bestDist) {
            bestDist = d;
            bestPieceIdx = i;
            bestEntryIdx = v;
            bestReverse = false;
          }
        }
      } else {
        // Open contour piece: can enter at start or end
        const dStart = dist(currTip, cand.points[0]);
        if (dStart < bestDist) {
          bestDist = dStart;
          bestPieceIdx = i;
          bestEntryIdx = 0;
          bestReverse = false;
        }
        const dEnd = dist(currTip, cand.points[cand.points.length - 1]);
        if (dEnd < bestDist) {
          bestDist = dEnd;
          bestPieceIdx = i;
          bestEntryIdx = cand.points.length - 1;
          bestReverse = true;
        }
      }
    }

    if (bestPieceIdx === -1) break;

    const chosen = remaining.splice(bestPieceIdx, 1)[0];
    const targetPt = chosen.closed
      ? chosen.points[bestEntryIdx]
      : bestReverse
      ? chosen.points[chosen.points.length - 1]
      : chosen.points[0];

    // CRITICAL CHECK: Only keep the pen down between concentric shells if:
    // 1) The bridge distance is short (<= stepMm * 2.4)
    // 2) The straight bridge segment currTip -> targetPt stays 100% INSIDE the letter's ink (never crosses white space!)
    const canStitchWithoutLift =
      bestDist <= stepMm * 2.4 &&
      isSegmentStrictlyInsideGlyph(currTip, targetPt, baseContours, 0.01);

    if (canStitchWithoutLift) {
      appendPieceToActive(chosen, bestEntryIdx, bestReverse);
    } else {
      // Flush current continuous stroke and lift pen to start the next pocket of this same letter
      if (activeStroke.length >= 2) {
        glyphPolylines.push({
          points: activeStroke,
          closed: false,
          kind: 'contour',
        });
      }
      activeStroke = [];
      appendPieceToActive(chosen, bestEntryIdx, bestReverse);
    }
  }

  if (activeStroke.length >= 2) {
    glyphPolylines.push({
      points: activeStroke,
      closed: false,
      kind: 'contour',
    });
  }

  return glyphPolylines;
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
  const w1 = Math.sin(xMm * 0.42 + yMm * 0.31);
  const w2 = Math.cos(xMm * 0.85 - yMm * 0.67);
  const w3 = Math.sin((xMm + yMm) * 1.35);
  const raw = (w1 * 0.45 + w2 * 0.35 + w3 * 0.2 + 1) * 0.5;
  const shaped = Math.pow(Math.max(0, Math.min(1, raw)), 1.8);
  return Number((shaped * maxVariationMm).toFixed(3));
}

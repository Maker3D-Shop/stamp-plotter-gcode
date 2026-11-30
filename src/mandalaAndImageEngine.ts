import {
  ImageItemConfig,
  ImagePresetSilhouetteId,
  MandalaConfig,
  MandalaPresetId,
  Point2D,
  Polyline,
} from './types';
import {
  buildContourFlowShadingPolylines,
  buildOrganicScribbleShadingPolylines,
  buildRealisticPencilSketchPolylines,
} from './pencilShadingEngine';

export const MANDALA_PRESETS: Array<{
  id: MandalaPresetId;
  name: string;
  description: string;
  defaultPetals: number;
  defaultRings: number;
}> = [
  {
    id: 'sacred_lotus',
    name: 'Flor de Lótus Sagrada',
    description:
      'Pétalas curvas em camadas concêntricas com arcos internos e gotas ornamentais',
    defaultPetals: 12,
    defaultRings: 5,
  },
  {
    id: 'geometric_star',
    name: 'Geometria Sagrada & Estrela',
    description:
      'Polígonos entrelaçados, estrelas rotacionadas e anéis harmônicos de precisão',
    defaultPetals: 16,
    defaultRings: 6,
  },
  {
    id: 'sunburst_filigree',
    name: 'Filigrana Solar Imperial',
    description:
      'Raios solares ondulados, arcos rendados e coroa de pérolas na borda',
    defaultPetals: 18,
    defaultRings: 5,
  },
  {
    id: 'celtic_rose',
    name: 'Rosácea Gótica / Celta',
    description:
      'Rosácea de vitral com trevos simétricos, arcos ogivais e medalhão central',
    defaultPetals: 8,
    defaultRings: 6,
  },
  {
    id: 'aztec_sun',
    name: 'Mandala Asteca / Tribal',
    description:
      'Anéis escalonados, setas solares, diamantes radiais e centro espiral sólido',
    defaultPetals: 16,
    defaultRings: 5,
  },
  {
    id: 'spirograph_flower',
    name: 'Guilloché / Espirógrafo Harmônico',
    description:
      'Curvas hipotrocoides contínuas de alta precisão sem levantar a caneta',
    defaultPetals: 14,
    defaultRings: 5,
  },
  {
    id: 'labyrinth_zen',
    name: 'Labirinto Zen Meditativo',
    description:
      'Caminho circular concêntrico com portais radiais e flor central',
    defaultPetals: 12,
    defaultRings: 6,
  },
];

/**
 * Built-in ready-to-plot Vector Silhouettes (Airplane, Butterfly, Heart, Crown, Compass, Chemistry Flask)
 * so the user can test silhouettes with 1 click or upload any custom photo!
 */
export const BUILTIN_SILHOUETTE_SVGS: Array<{
  id: ImagePresetSilhouetteId;
  name: string;
  svg: string;
}> = [
  {
    id: 'airplane_jet',
    name: 'Avião (Silhueta Limpa)',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">
      <path d="M100 12 C105 12 109 22 109 36 L109 78 L186 122 L186 136 L109 112 L109 156 L136 174 L136 186 L100 176 L64 186 L64 174 L91 156 L91 112 L14 136 L14 122 L91 78 L91 36 C91 22 95 12 100 12 Z" fill="#000" stroke="#000" stroke-width="2"/>
    </svg>`,
  },
  {
    id: 'butterfly',
    name: 'Borboleta Monarca (Silhueta)',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">
      <path d="M100 55 C103 55 104 68 104 82 C125 45 175 25 186 58 C194 82 168 106 144 114 C170 122 178 154 156 172 C136 186 112 158 103 134 C103 150 102 165 100 165 C98 165 97 150 97 134 C88 158 64 186 44 172 C22 154 30 122 56 114 C32 106 6 82 14 58 C25 25 75 45 96 82 C96 68 97 55 100 55 Z" fill="#000" stroke="#000" stroke-width="2"/>
    </svg>`,
  },
  {
    id: 'heart_ribbon',
    name: 'Coração Clássico (Silhueta)',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">
      <path d="M100 176 C100 176 22 124 22 68 C22 40 44 22 68 22 C84 22 95 31 100 44 C105 31 116 22 132 22 C156 22 178 40 178 68 C178 124 100 176 100 176 Z" fill="#000" stroke="#000" stroke-width="2"/>
    </svg>`,
  },
  {
    id: 'crown_royal',
    name: 'Coroa Imperial (Silhueta)',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">
      <path d="M24 154 L16 64 L62 104 L100 44 L138 104 L184 64 L176 154 Z M24 164 L176 164 L176 176 L24 176 Z" fill="#000" stroke="#000" stroke-width="2"/>
    </svg>`,
  },
  {
    id: 'star_compass',
    name: 'Rosa dos Ventos (Silhueta)',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">
      <path d="M100 10 L118 72 L156 44 L128 82 L190 100 L128 118 L156 156 L118 128 L100 190 L82 128 L44 156 L72 118 L10 100 L72 82 L44 44 L82 72 Z" fill="#000" stroke="#000" stroke-width="2"/>
    </svg>`,
  },
  {
    id: 'chemistry_flask',
    name: 'Erlenmeyer Química (Silhueta)',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">
      <path d="M78 24 L122 24 L122 36 L112 36 L112 72 L166 162 C172 172 166 182 154 182 L46 182 C34 182 28 172 34 162 L88 72 L88 36 L78 36 Z" fill="#000" stroke="#000" stroke-width="2"/>
    </svg>`,
  },
];

function makeCirclePoly(
  cx: number,
  cy: number,
  r: number,
  steps = 72
): Polyline {
  const pts: Point2D[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    pts.push({
      x: cx + Math.cos(a) * r,
      y: cy + Math.sin(a) * r,
    });
  }
  return { points: pts, closed: true, kind: 'contour' };
}

/**
 * Generates clean, continuous 2D plotter polylines for a parametric mandala
 * inside local coordinates (0..widthMm, 0..heightMm).
 */
export function buildMandalaLocalPolylines(
  widthMm: number,
  heightMm: number,
  cfg: MandalaConfig
): Polyline[] {
  const polylines: Polyline[] = [];
  const cx = widthMm / 2;
  const cy = heightMm / 2;
  const maxR = Math.max(4, Math.min(widthMm, heightMm) * 0.48);

  const petals = Math.max(4, Math.min(48, Math.round(cfg.petals || 12)));
  const rings = Math.max(2, Math.min(12, Math.round(cfg.rings || 5)));
  const detail = Math.max(1, Math.min(3, Math.round(cfg.detailLevel || 2)));

  // 1. Center solid spiral dot + inner core ring
  const coreR = maxR * 0.08;
  const spiralPts: Point2D[] = [];
  const spiralTurns = 3;
  const spiralSteps = 48;
  for (let i = 0; i <= spiralSteps; i++) {
    const t = i / spiralSteps;
    const r = coreR * 0.7 * (1 - t);
    const a = t * spiralTurns * Math.PI * 2;
    spiralPts.push({
      x: cx + Math.cos(a) * r,
      y: cy + Math.sin(a) * r,
    });
  }
  polylines.push({ points: spiralPts, closed: false, kind: 'contour' });
  polylines.push(makeCirclePoly(cx, cy, coreR, 48));

  // 2. Optional Inner Star
  if (cfg.innerStar) {
    const starPts: Point2D[] = [];
    const starTips = petals;
    const rIn = coreR * 1.05;
    const rOut = maxR * 0.23;
    for (let i = 0; i <= starTips * 2; i++) {
      const a = (i / (starTips * 2)) * Math.PI * 2;
      const r = i % 2 === 0 ? rOut : rIn;
      starPts.push({
        x: cx + Math.cos(a) * r,
        y: cy + Math.sin(a) * r,
      });
    }
    polylines.push({ points: starPts, closed: true, kind: 'contour' });
  }

  // 3. Concentric Rings according to preset
  const startR = maxR * 0.16;
  const usableR = maxR * 0.80;
  const ringStep = usableR / rings;

  for (let ringIdx = 0; ringIdx < rings; ringIdx++) {
    const r0 = startR + ringIdx * ringStep;
    const r1 = r0 + ringStep;
    const rMid = (r0 + r1) * 0.5;
    const phaseShift = (ringIdx % 2) * (Math.PI / petals);

    if (cfg.preset === 'sacred_lotus') {
      const lotusPts: Point2D[] = [];
      const segsPerPetal = 14 * detail;
      const totalSteps = petals * segsPerPetal;
      for (let s = 0; s <= totalSteps; s++) {
        const u = (s / segsPerPetal) % 1;
        const petalIdx = Math.floor(s / segsPerPetal);
        const baseAng = (petalIdx / petals) * Math.PI * 2 + phaseShift;
        const nextAng = ((petalIdx + 1) / petals) * Math.PI * 2 + phaseShift;
        const ang = baseAng + (nextAng - baseAng) * u;
        const shape = Math.pow(Math.sin(u * Math.PI), 0.72);
        const r = r0 + (r1 - r0) * shape;
        lotusPts.push({
          x: cx + Math.cos(ang) * r,
          y: cy + Math.sin(ang) * r,
        });
      }
      polylines.push({ points: lotusPts, closed: true, kind: 'contour' });

      if (detail >= 2) {
        const echoPts: Point2D[] = [];
        for (let s = 0; s <= totalSteps; s++) {
          const u = (s / segsPerPetal) % 1;
          const petalIdx = Math.floor(s / segsPerPetal);
          const baseAng = (petalIdx / petals) * Math.PI * 2 + phaseShift;
          const nextAng = ((petalIdx + 1) / petals) * Math.PI * 2 + phaseShift;
          const ang = baseAng + (nextAng - baseAng) * u;
          const shape = Math.pow(Math.sin(u * Math.PI), 0.85);
          const r = r0 + (r1 - r0) * 0.68 * shape;
          echoPts.push({
            x: cx + Math.cos(ang) * r,
            y: cy + Math.sin(ang) * r,
          });
        }
        polylines.push({ points: echoPts, closed: true, kind: 'hatch' });
      }
      polylines.push(makeCirclePoly(cx, cy, r1, 80));
    } else if (cfg.preset === 'geometric_star') {
      const polyCount = detail >= 2 ? 2 : 1;
      for (let p = 0; p < polyCount; p++) {
        const pts: Point2D[] = [];
        const rot = phaseShift + (p * Math.PI) / petals;
        for (let i = 0; i <= petals * 2; i++) {
          const a = rot + (i / (petals * 2)) * Math.PI * 2;
          const r = i % 2 === 0 ? r1 : r0;
          pts.push({
            x: cx + Math.cos(a) * r,
            y: cy + Math.sin(a) * r,
          });
        }
        polylines.push({ points: pts, closed: true, kind: 'contour' });
      }
      polylines.push(makeCirclePoly(cx, cy, r1, 80));
    } else if (cfg.preset === 'sunburst_filigree') {
      const wavePts: Point2D[] = [];
      const steps = petals * 18;
      for (let i = 0; i <= steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        const w1 = Math.sin(a * petals + phaseShift);
        const w2 = Math.cos(a * petals * 2);
        const r = rMid + (r1 - r0) * 0.42 * (0.75 * w1 + 0.25 * w2);
        wavePts.push({
          x: cx + Math.cos(a) * r,
          y: cy + Math.sin(a) * r,
        });
      }
      polylines.push({ points: wavePts, closed: true, kind: 'contour' });

      if (detail >= 2) {
        for (let k = 0; k < petals; k++) {
          const a = (k / petals) * Math.PI * 2 + phaseShift;
          polylines.push({
            points: [
              { x: cx + Math.cos(a) * r0, y: cy + Math.sin(a) * r0 },
              { x: cx + Math.cos(a) * r1, y: cy + Math.sin(a) * r1 },
            ],
            closed: false,
            kind: 'hatch',
          });
        }
      }
      polylines.push(makeCirclePoly(cx, cy, r1, 80));
    } else if (cfg.preset === 'celtic_rose') {
      const archPts: Point2D[] = [];
      const steps = petals * 20;
      for (let i = 0; i <= steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        const lobe = Math.abs(Math.cos((a + phaseShift) * (petals / 2)));
        const subLobe = 0.18 * Math.sin((a + phaseShift) * petals * 1.5);
        const r = r0 + (r1 - r0) * Math.min(1, Math.max(0.05, lobe + subLobe));
        archPts.push({
          x: cx + Math.cos(a) * r,
          y: cy + Math.sin(a) * r,
        });
      }
      polylines.push({ points: archPts, closed: true, kind: 'contour' });
      polylines.push(makeCirclePoly(cx, cy, r0 + (r1 - r0) * 0.96, 80));
    } else if (cfg.preset === 'spirograph_flower') {
      // Continuous hypotrochoid spirograph ring
      const spiroPts: Point2D[] = [];
      const steps = petals * 28;
      const amp = (r1 - r0) * 0.48;
      for (let i = 0; i <= steps; i++) {
        const t = (i / steps) * Math.PI * 2;
        const r = rMid + amp * Math.sin(t * petals + phaseShift);
        const ang = t + (0.28 / petals) * Math.cos(t * petals + phaseShift);
        spiroPts.push({
          x: cx + Math.cos(ang) * r,
          y: cy + Math.sin(ang) * r,
        });
      }
      polylines.push({ points: spiroPts, closed: true, kind: 'contour' });
    } else if (cfg.preset === 'labyrinth_zen') {
      // Labyrinth ring with radial gate
      const gapAng = Math.PI / petals;
      const startAng = phaseShift + gapAng;
      const endAng = phaseShift + Math.PI * 2 - gapAng;
      const arcPts: Point2D[] = [];
      const steps = 72;
      for (let i = 0; i <= steps; i++) {
        const a = startAng + ((endAng - startAng) * i) / steps;
        arcPts.push({
          x: cx + Math.cos(a) * r1,
          y: cy + Math.sin(a) * r1,
        });
      }
      arcPts.push({
        x: cx + Math.cos(endAng) * r0,
        y: cy + Math.sin(endAng) * r0,
      });
      polylines.push({ points: arcPts, closed: false, kind: 'contour' });
    } else {
      // aztec_sun
      const stepPts: Point2D[] = [];
      for (let k = 0; k < petals; k++) {
        const a0 = (k / petals) * Math.PI * 2 + phaseShift;
        const a1 = ((k + 0.25) / petals) * Math.PI * 2 + phaseShift;
        const a2 = ((k + 0.5) / petals) * Math.PI * 2 + phaseShift;
        const a3 = ((k + 0.75) / petals) * Math.PI * 2 + phaseShift;
        const a4 = ((k + 1) / petals) * Math.PI * 2 + phaseShift;

        if (ringIdx % 2 === 0) {
          stepPts.push({ x: cx + Math.cos(a0) * r0, y: cy + Math.sin(a0) * r0 });
          stepPts.push({ x: cx + Math.cos(a2) * r1, y: cy + Math.sin(a2) * r1 });
          stepPts.push({ x: cx + Math.cos(a4) * r0, y: cy + Math.sin(a4) * r0 });
        } else {
          stepPts.push({ x: cx + Math.cos(a0) * r0, y: cy + Math.sin(a0) * r0 });
          stepPts.push({ x: cx + Math.cos(a1) * r0, y: cy + Math.sin(a1) * r0 });
          stepPts.push({ x: cx + Math.cos(a1) * r1, y: cy + Math.sin(a1) * r1 });
          stepPts.push({ x: cx + Math.cos(a3) * r1, y: cy + Math.sin(a3) * r1 });
          stepPts.push({ x: cx + Math.cos(a3) * r0, y: cy + Math.sin(a3) * r0 });
        }
      }
      if (stepPts.length > 0) {
        stepPts.push({ ...stepPts[0] });
        polylines.push({ points: stepPts, closed: true, kind: 'contour' });
      }
      polylines.push(makeCirclePoly(cx, cy, r1, 80));
    }
  }

  // 4. Outer double border & ornamental pearl dots
  const outerBorderR = maxR * 0.98;
  polylines.push(makeCirclePoly(cx, cy, outerBorderR, 96));

  if (cfg.outerDots) {
    const dotRingR = maxR * 0.91;
    const dotRadius = Math.max(
      0.28,
      Math.min(1.1, (maxR * 0.09) / (petals * 0.35))
    );
    for (let k = 0; k < petals; k++) {
      const a = ((k + 0.5) / petals) * Math.PI * 2;
      const dcx = cx + Math.cos(a) * dotRingR;
      const dcy = cy + Math.sin(a) * dotRingR;
      polylines.push(makeCirclePoly(dcx, dcy, dotRadius, 14));
    }
  }

  return polylines;
}

/**
 * Ramer-Douglas-Peucker polyline simplification
 */
function simplifyPolyline(pts: Point2D[], epsilon: number): Point2D[] {
  if (pts.length <= 2) return pts;
  let dmax = 0;
  let index = 0;
  const start = pts[0];
  const end = pts[pts.length - 1];
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lenSq = dx * dx + dy * dy;

  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i];
    let d = 0;
    if (lenSq < 1e-10) {
      d = Math.hypot(p.x - start.x, p.y - start.y);
    } else {
      d =
        Math.abs(dy * p.x - dx * p.y + end.x * start.y - end.y * start.x) /
        Math.sqrt(lenSq);
    }
    if (d > dmax) {
      index = i;
      dmax = d;
    }
  }

  if (dmax > epsilon) {
    const rec1 = simplifyPolyline(pts.slice(0, index + 1), epsilon);
    const rec2 = simplifyPolyline(pts.slice(index), epsilon);
    return [...rec1.slice(0, rec1.length - 1), ...rec2];
  }
  return [start, end];
}

/**
 * Chaikin corner-cutting smoothing for raster-traced polylines
 */
function smoothPolylineChaikin(
  pts: Point2D[],
  closed: boolean,
  iterations: number
): Point2D[] {
  let curr = pts;
  for (let it = 0; it < iterations; it++) {
    if (curr.length < 3) break;
    const next: Point2D[] = [];
    const n = curr.length;
    const limit = closed ? n : n - 1;
    if (!closed) next.push(curr[0]);
    for (let i = 0; i < limit; i++) {
      const p0 = curr[i];
      const p1 = curr[(i + 1) % n];
      next.push({
        x: 0.75 * p0.x + 0.25 * p1.x,
        y: 0.75 * p0.y + 0.25 * p1.y,
      });
      next.push({
        x: 0.25 * p0.x + 0.75 * p1.x,
        y: 0.25 * p0.y + 0.75 * p1.y,
      });
    }
    if (!closed) next.push(curr[n - 1]);
    curr = next;
  }
  return curr;
}

function computePolygonSignedArea(pts: Point2D[]): number {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const p1 = pts[i];
    const p2 = pts[(i + 1) % pts.length];
    area += p1.x * p2.y - p2.x * p1.y;
  }
  return area * 0.5;
}

function isPointInsidePolygon(pt: Point2D, poly: Point2D[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x,
      yi = poly[i].y;
    const xj = poly[j].x,
      yj = poly[j].y;
    const intersect =
      yi > pt.y !== yj > pt.y &&
      pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Filters a set of contours so ONLY the outer silhouette(s) remain (e.g. an airplane's outer profile without internal noise/windows)
 */
export function filterOuterSilhouettesOnly(
  polylines: Polyline[],
  minAreaMm2 = 2.0
): Polyline[] {
  if (polylines.length <= 1) return polylines;

  const withMeta = polylines
    .map((poly) => {
      const absArea = Math.abs(computePolygonSignedArea(poly.points));
      let minX = Infinity,
        minY = Infinity,
        maxX = -Infinity,
        maxY = -Infinity;
      for (const p of poly.points) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
      const bboxArea = Math.max(0.1, (maxX - minX) * (maxY - minY));
      return {
        poly,
        scoreArea: Math.max(absArea, bboxArea * 0.35),
        samplePt: poly.points[0] || { x: 0, y: 0 },
      };
    })
    .filter((item) => item.scoreArea >= minAreaMm2)
    .sort((a, b) => b.scoreArea - a.scoreArea);

  if (withMeta.length === 0) return polylines.slice(0, 1);

  const maxArea = withMeta[0].scoreArea;
  const kept: typeof withMeta = [];

  for (const cand of withMeta) {
    // Discard tiny specks (< 3% of the main object area)
    if (cand.scoreArea < maxArea * 0.035) continue;

    // Check if this contour is strictly inside any already-kept larger outer silhouette
    let insideLarger = false;
    for (const outer of kept) {
      if (
        outer.poly.points.length >= 3 &&
        isPointInsidePolygon(cand.samplePt, outer.poly.points)
      ) {
        insideLarger = true;
        break;
      }
    }
    if (!insideLarger) {
      kept.push(cand);
    }
  }

  return kept.map((k) => k.poly);
}

/**
 * Extracts vector polylines directly from an SVG string
 */
export function extractPolylinesFromSvgString(
  svgText: string,
  targetWidthMm: number,
  targetHeightMm: number
): Polyline[] {
  if (typeof document === 'undefined') return [];
  const parser = new DOMParser();
  const doc = parser.parseFromString(svgText, 'image/svg+xml');
  const svgEl = doc.querySelector('svg');
  if (!svgEl) return [];

  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = '-9999px';
  host.style.top = '-9999px';
  host.style.width = '1000px';
  host.style.height = '1000px';
  host.style.visibility = 'hidden';
  document.body.appendChild(host);

  const clonedSvg = svgEl.cloneNode(true) as SVGSVGElement;
  if (!clonedSvg.getAttribute('width')) clonedSvg.setAttribute('width', '500');
  if (!clonedSvg.getAttribute('height'))
    clonedSvg.setAttribute('height', '500');
  host.appendChild(clonedSvg);

  const rawPolys: Polyline[] = [];

  try {
    const geomEls = clonedSvg.querySelectorAll(
      'path, circle, rect, ellipse, line, polyline, polygon'
    );
    const rootCtm = clonedSvg.getScreenCTM();
    const rootInv = rootCtm ? rootCtm.inverse() : null;

    geomEls.forEach((el) => {
      const geom = el as unknown as SVGGeometryElement;
      if (typeof geom.getTotalLength !== 'function') return;
      let totalLen = 0;
      try {
        totalLen = geom.getTotalLength();
      } catch {
        return;
      }
      if (!isFinite(totalLen) || totalLen <= 0.1) return;

      const elCtm = geom.getScreenCTM();
      const transformPt = (x: number, y: number): Point2D => {
        if (elCtm && rootInv) {
          const m = rootInv.multiply(elCtm);
          return {
            x: x * m.a + y * m.c + m.e,
            y: x * m.b + y * m.d + m.f,
          };
        }
        return { x, y };
      };

      const numSamples = Math.max(
        12,
        Math.min(600, Math.ceil(totalLen / 1.5))
      );
      let currentPts: Point2D[] = [];
      let prevRaw: Point2D | null = null;
      const avgStep = totalLen / numSamples;

      for (let i = 0; i <= numSamples; i++) {
        const dist = (i / numSamples) * totalLen;
        const pt = geom.getPointAtLength(dist);
        const mapped = transformPt(pt.x, pt.y);

        if (prevRaw) {
          const jump = Math.hypot(pt.x - prevRaw.x, pt.y - prevRaw.y);
          if (jump > avgStep * 3.8 && currentPts.length >= 2) {
            rawPolys.push({
              points: currentPts,
              closed: false,
              kind: 'contour',
            });
            currentPts = [];
          }
        }
        currentPts.push(mapped);
        prevRaw = { x: pt.x, y: pt.y };
      }

      if (currentPts.length >= 2) {
        const first = currentPts[0];
        const last = currentPts[currentPts.length - 1];
        const closed = Math.hypot(last.x - first.x, last.y - first.y) < 1.5;
        rawPolys.push({
          points: currentPts,
          closed,
          kind: 'contour',
        });
      }
    });
  } finally {
    document.body.removeChild(host);
  }

  if (rawPolys.length === 0) return [];

  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const poly of rawPolys) {
    for (const p of poly.points) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
  }

  const spanX = Math.max(1e-3, maxX - minX);
  const spanY = Math.max(1e-3, maxY - minY);
  const scale = Math.min(targetWidthMm / spanX, targetHeightMm / spanY);
  const offsetX = (targetWidthMm - spanX * scale) * 0.5;
  const offsetY = (targetHeightMm - spanY * scale) * 0.5;

  return rawPolys.map((poly) => {
    const scaled = poly.points.map((p) => ({
      x: offsetX + (p.x - minX) * scale,
      y: offsetY + (p.y - minY) * scale,
    }));
    const simplified = simplifyPolyline(scaled, 0.06);
    return {
      ...poly,
      points: simplified,
    };
  });
}

/**
 * Applies brightness, contrast, and box blur preprocessing to a grayscale grid
 */
function preprocessGrayGrid(
  rawGray: Float32Array,
  gridW: number,
  gridH: number,
  brightness = 0,
  contrast = 0,
  blurRadius = 0
): Float32Array {
  const out = new Float32Array(gridW * gridH);
  const factor = (259 * (contrast + 255)) / (255 * (259 - contrast));

  for (let i = 0; i < rawGray.length; i++) {
    let v = rawGray[i] + brightness;
    v = factor * (v - 128) + 128;
    out[i] = Math.max(0, Math.min(255, v));
  }

  if (blurRadius <= 0) return out;

  const r = Math.min(3, Math.round(blurRadius));
  const blurred = new Float32Array(gridW * gridH);
  for (let y = 0; y < gridH; y++) {
    for (let x = 0; x < gridW; x++) {
      let sum = 0;
      let count = 0;
      for (let dy = -r; dy <= r; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= gridH) continue;
        for (let dx = -r; dx <= r; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= gridW) continue;
          sum += out[ny * gridW + nx];
          count++;
        }
      }
      blurred[y * gridW + x] = sum / Math.max(1, count);
    }
  }
  return blurred;
}

/**
 * Computes Sobel edge gradient magnitude field (0..255) for color photos where simple P&B threshold fails!
 */
function computeSobelEdgeField(
  gray: Float32Array,
  gridW: number,
  gridH: number
): Float32Array {
  const edges = new Float32Array(gridW * gridH);
  // Fill with 255 (white background) and 0 on strong edges so Marching Squares can trace edges cleanly
  edges.fill(255);

  for (let y = 1; y < gridH - 1; y++) {
    for (let x = 1; x < gridW - 1; x++) {
      const tl = gray[(y - 1) * gridW + (x - 1)];
      const tc = gray[(y - 1) * gridW + x];
      const tr = gray[(y - 1) * gridW + (x + 1)];
      const ml = gray[y * gridW + (x - 1)];
      const mr = gray[y * gridW + (x + 1)];
      const bl = gray[(y + 1) * gridW + (x - 1)];
      const bc = gray[(y + 1) * gridW + x];
      const br = gray[(y + 1) * gridW + (x + 1)];

      const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
      const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
      const mag = Math.min(255, Math.hypot(gx, gy) * 0.35);
      // Invert so high gradient = dark (0), flat area = light (255)
      edges[y * gridW + x] = 255 - mag;
    }
  }
  return edges;
}

/**
 * Marching Squares contour extractor + Stitcher on a grayscale grid (0..255).
 */
function traceMarchingSquaresContours(
  gray: Float32Array,
  gridW: number,
  gridH: number,
  threshold: number,
  invert: boolean,
  targetWidthMm: number,
  targetHeightMm: number,
  smoothingIter: number,
  minPointsFilter = 4
): Polyline[] {
  const isInside = (gx: number, gy: number): boolean => {
    if (gx < 0 || gy < 0 || gx >= gridW || gy >= gridH) return false;
    const val = gray[gy * gridW + gx];
    return invert ? val >= threshold : val < threshold;
  };

  interface Seg {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  }

  const segments: Seg[] = [];

  for (let y = 0; y < gridH - 1; y++) {
    for (let x = 0; x < gridW - 1; x++) {
      const tl = isInside(x, y) ? 1 : 0;
      const tr = isInside(x + 1, y) ? 1 : 0;
      const br = isInside(x + 1, y + 1) ? 1 : 0;
      const bl = isInside(x, y + 1) ? 1 : 0;
      const code = (tl << 3) | (tr << 2) | (br << 1) | bl;
      if (code === 0 || code === 15) continue;

      const top = { x: x + 0.5, y };
      const right = { x: x + 1, y: y + 0.5 };
      const bottom = { x: x + 0.5, y: y + 1 };
      const left = { x, y: y + 0.5 };

      const addSeg = (a: Point2D, b: Point2D) => {
        segments.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y });
      };

      switch (code) {
        case 1:
        case 14:
          addSeg(left, bottom);
          break;
        case 2:
        case 13:
          addSeg(bottom, right);
          break;
        case 3:
        case 12:
          addSeg(left, right);
          break;
        case 4:
        case 11:
          addSeg(top, right);
          break;
        case 5:
          addSeg(left, top);
          addSeg(bottom, right);
          break;
        case 6:
        case 9:
          addSeg(top, bottom);
          break;
        case 7:
        case 8:
          addSeg(left, top);
          break;
        case 10:
          addSeg(top, right);
          addSeg(left, bottom);
          break;
      }
    }
  }

  if (segments.length === 0) return [];

  const keyOf = (x: number, y: number) =>
    `${Math.round(x * 2)},${Math.round(y * 2)}`;
  const adj = new Map<string, number[]>();

  for (let i = 0; i < segments.length; i++) {
    const s = segments[i];
    const k1 = keyOf(s.x1, s.y1);
    const k2 = keyOf(s.x2, s.y2);
    if (!adj.has(k1)) adj.set(k1, []);
    if (!adj.has(k2)) adj.set(k2, []);
    adj.get(k1)!.push(i);
    adj.get(k2)!.push(i);
  }

  const visited = new Uint8Array(segments.length);
  const sx = targetWidthMm / (gridW - 1);
  const sy = targetHeightMm / (gridH - 1);
  const polylines: Polyline[] = [];

  for (let i = 0; i < segments.length; i++) {
    if (visited[i]) continue;
    visited[i] = 1;
    const s0 = segments[i];
    const chain: Point2D[] = [
      { x: s0.x1, y: s0.y1 },
      { x: s0.x2, y: s0.y2 },
    ];

    let growing = true;
    while (growing) {
      growing = false;
      const tail = chain[chain.length - 1];
      const k = keyOf(tail.x, tail.y);
      const neighbors = adj.get(k);
      if (!neighbors) break;
      for (const nIdx of neighbors) {
        if (visited[nIdx]) continue;
        visited[nIdx] = 1;
        const ns = segments[nIdx];
        if (keyOf(ns.x1, ns.y1) === k) {
          chain.push({ x: ns.x2, y: ns.y2 });
        } else {
          chain.push({ x: ns.x1, y: ns.y1 });
        }
        growing = true;
        break;
      }
    }

    growing = true;
    while (growing) {
      growing = false;
      const head = chain[0];
      const k = keyOf(head.x, head.y);
      const neighbors = adj.get(k);
      if (!neighbors) break;
      for (const nIdx of neighbors) {
        if (visited[nIdx]) continue;
        visited[nIdx] = 1;
        const ns = segments[nIdx];
        if (keyOf(ns.x1, ns.y1) === k) {
          chain.unshift({ x: ns.x2, y: ns.y2 });
        } else {
          chain.unshift({ x: ns.x1, y: ns.y1 });
        }
        growing = true;
        break;
      }
    }

    if (chain.length < Math.max(3, minPointsFilter)) continue;

    let mmPts = chain.map((p) => ({
      x: p.x * sx,
      y: p.y * sy,
    }));

    const closed =
      Math.hypot(
        mmPts[mmPts.length - 1].x - mmPts[0].x,
        mmPts[mmPts.length - 1].y - mmPts[0].y
      ) <
      Math.max(sx, sy) * 1.6;

    mmPts = simplifyPolyline(mmPts, Math.min(sx, sy) * 0.42);
    if (smoothingIter > 0 && mmPts.length >= 4) {
      mmPts = smoothPolylineChaikin(mmPts, closed, Math.min(3, smoothingIter));
    }

    if (mmPts.length >= 2) {
      if (closed) {
        mmPts.push({ ...mmPts[0] });
      }
      polylines.push({
        points: mmPts,
        closed,
        kind: 'contour',
      });
    }
  }

  return polylines;
}

/**
 * Generates dark-region scanline fill lines on the grayscale grid
 */
function traceDarkFillLines(
  gray: Float32Array,
  gridW: number,
  gridH: number,
  threshold: number,
  invert: boolean,
  targetWidthMm: number,
  targetHeightMm: number,
  lineSpacingMm: number,
  verticalPass = false
): Polyline[] {
  const polylines: Polyline[] = [];
  const stepMm = Math.max(0.25, lineSpacingMm);

  if (!verticalPass) {
    const numRows = Math.max(4, Math.floor(targetHeightMm / stepMm));
    for (let r = 0; r <= numRows; r++) {
      const yMm = r * stepMm;
      if (yMm > targetHeightMm) break;
      const gy = Math.min(
        gridH - 1,
        Math.max(0, Math.round((yMm / targetHeightMm) * (gridH - 1)))
      );

      let inDark = false;
      let startXMm = 0;

      for (let gx = 0; gx < gridW; gx++) {
        const val = gray[gy * gridW + gx];
        const dark = invert ? val >= threshold : val < threshold;
        const xMm = (gx / (gridW - 1)) * targetWidthMm;

        if (dark && !inDark) {
          inDark = true;
          startXMm = xMm;
        } else if (!dark && inDark) {
          inDark = false;
          if (xMm - startXMm >= 0.25) {
            const pts =
              r % 2 === 0
                ? [
                    { x: startXMm, y: yMm },
                    { x: xMm, y: yMm },
                  ]
                : [
                    { x: xMm, y: yMm },
                    { x: startXMm, y: yMm },
                  ];
            polylines.push({ points: pts, closed: false, kind: 'hatch' });
          }
        }
      }

      if (inDark && targetWidthMm - startXMm >= 0.25) {
        const pts =
          r % 2 === 0
            ? [
                { x: startXMm, y: yMm },
                { x: targetWidthMm, y: yMm },
              ]
            : [
                { x: targetWidthMm, y: yMm },
                { x: startXMm, y: yMm },
              ];
        polylines.push({ points: pts, closed: false, kind: 'hatch' });
      }
    }
  } else {
    const numCols = Math.max(4, Math.floor(targetWidthMm / stepMm));
    for (let c = 0; c <= numCols; c++) {
      const xMm = c * stepMm;
      if (xMm > targetWidthMm) break;
      const gx = Math.min(
        gridW - 1,
        Math.max(0, Math.round((xMm / targetWidthMm) * (gridW - 1)))
      );

      let inDark = false;
      let startYMm = 0;

      for (let gy = 0; gy < gridH; gy++) {
        const val = gray[gy * gridW + gx];
        const dark = invert ? val >= threshold : val < threshold;
        const yMm = (gy / (gridH - 1)) * targetHeightMm;

        if (dark && !inDark) {
          inDark = true;
          startYMm = yMm;
        } else if (!dark && inDark) {
          inDark = false;
          if (yMm - startYMm >= 0.25) {
            const pts =
              c % 2 === 0
                ? [
                    { x: xMm, y: startYMm },
                    { x: xMm, y: yMm },
                  ]
                : [
                    { x: xMm, y: yMm },
                    { x: xMm, y: startYMm },
                  ];
            polylines.push({ points: pts, closed: false, kind: 'hatch' });
          }
        }
      }
    }
  }

  return polylines;
}

/**
 * Generates artistic modulated wave-hatch / halftone lines from image brightness
 */
function traceHalftoneWavePolylines(
  gray: Float32Array,
  gridW: number,
  gridH: number,
  threshold: number,
  invert: boolean,
  targetWidthMm: number,
  targetHeightMm: number,
  lineSpacingMm: number
): Polyline[] {
  const polylines: Polyline[] = [];
  const stepMm = Math.max(0.45, lineSpacingMm * 1.4);
  const numRows = Math.max(6, Math.floor(targetHeightMm / stepMm));
  const maxAmp = stepMm * 0.44;
  const freq = (Math.PI * 2) / Math.max(0.8, stepMm * 0.85);

  for (let r = 0; r <= numRows; r++) {
    const yBaseMm = r * stepMm;
    if (yBaseMm > targetHeightMm) break;
    const gy = Math.min(
      gridH - 1,
      Math.max(0, Math.round((yBaseMm / targetHeightMm) * (gridH - 1)))
    );

    let currentPts: Point2D[] = [];
    const samplesX = Math.max(80, Math.round(targetWidthMm * 5));

    for (let s = 0; s <= samplesX; s++) {
      const u = r % 2 === 0 ? s / samplesX : 1 - s / samplesX;
      const xMm = u * targetWidthMm;
      const gx = Math.min(gridW - 1, Math.max(0, Math.round(u * (gridW - 1))));
      const val = gray[gy * gridW + gx];
      const darkness = invert
        ? Math.max(0, (val - (255 - threshold)) / Math.max(1, threshold))
        : Math.max(0, (threshold - val) / Math.max(1, threshold));

      if (darkness <= 0.05) {
        if (currentPts.length >= 2) {
          polylines.push({
            points: simplifyPolyline(currentPts, 0.04),
            closed: false,
            kind: 'hatch',
          });
        }
        currentPts = [];
      } else {
        const amp = Math.min(1, darkness) * maxAmp;
        const yMm = yBaseMm + Math.sin(xMm * freq) * amp;
        currentPts.push({ x: xMm, y: yMm });
      }
    }

    if (currentPts.length >= 2) {
      polylines.push({
        points: simplifyPolyline(currentPts, 0.04),
        closed: false,
        kind: 'hatch',
      });
    }
  }

  return polylines;
}

/**
 * Generates a continuous spiral engraving where wave amplitude depends on image darkness
 */
function traceSpiralEngravingPolylines(
  gray: Float32Array,
  gridW: number,
  gridH: number,
  threshold: number,
  invert: boolean,
  targetWidthMm: number,
  targetHeightMm: number,
  lineSpacingMm: number
): Polyline[] {
  const cx = targetWidthMm * 0.5;
  const cy = targetHeightMm * 0.5;
  const maxR = Math.min(targetWidthMm, targetHeightMm) * 0.48;
  const pitch = Math.max(0.5, lineSpacingMm * 1.5);
  const turns = Math.max(4, maxR / pitch);
  const maxAmp = pitch * 0.42;

  const polylines: Polyline[] = [];
  let currentPts: Point2D[] = [];
  const totalSteps = Math.round(turns * 110);

  for (let i = 0; i <= totalSteps; i++) {
    const t = i / totalSteps;
    const angle = t * turns * Math.PI * 2;
    const baseR = t * maxR;
    const bx = cx + Math.cos(angle) * baseR;
    const by = cy + Math.sin(angle) * baseR;

    const gx = Math.min(
      gridW - 1,
      Math.max(0, Math.round((bx / targetWidthMm) * (gridW - 1)))
    );
    const gy = Math.min(
      gridH - 1,
      Math.max(0, Math.round((by / targetHeightMm) * (gridH - 1)))
    );
    const val = gray[gy * gridW + gx];
    const darkness = invert
      ? Math.max(0, (val - (255 - threshold)) / Math.max(1, threshold))
      : Math.max(0, (threshold - val) / Math.max(1, threshold));

    if (darkness <= 0.04) {
      if (currentPts.length >= 2) {
        polylines.push({
          points: simplifyPolyline(currentPts, 0.04),
          closed: false,
          kind: 'contour',
        });
      }
      currentPts = [];
    } else {
      const wave = Math.sin(i * 0.85) * Math.min(1, darkness) * maxAmp;
      const r = Math.max(0, baseR + wave);
      currentPts.push({
        x: cx + Math.cos(angle) * r,
        y: cy + Math.sin(angle) * r,
      });
    }
  }

  if (currentPts.length >= 2) {
    polylines.push({
      points: simplifyPolyline(currentPts, 0.04),
      closed: false,
      kind: 'contour',
    });
  }

  return polylines;
}

/**
 * Vectorizes an uploaded image (SVG or PNG/JPG/WebP) into local 2D plotter polylines (0..widthMm, 0..heightMm).
 * Supports:
 * - `silhouette_only`: Extracts ONLY the clean outer silhouette (e.g., an airplane, bird, icon) discarding inner clutter!
 * - `smart_edges`: Sobel Edge Detector that works beautifully on color photos where simple black & white threshold looks bad!
 * - `multi_tone`: 3-level tonal isolines (dark, mid, highlight contours) for rich photographic depth!
 * - `contours`, `contours_and_fill`, `cross_hatch`, `halftone_hatch`, `spiral_engraving`
 */
export async function vectorizeImageToPolylines(
  imgConfig: ImageItemConfig,
  widthMm: number,
  heightMm: number
): Promise<Polyline[]> {
  if (imgConfig.isSvg && imgConfig.rawSvgText) {
    const svgPolys = extractPolylinesFromSvgString(
      imgConfig.rawSvgText,
      widthMm,
      heightMm
    );
    if (svgPolys.length > 0) {
      if (imgConfig.traceMode === 'silhouette_only') {
        return filterOuterSilhouettesOnly(svgPolys, 1.0);
      }
      if (imgConfig.traceMode === 'contours') {
        return svgPolys;
      }
    }
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = (e) => reject(e);
    el.src = imgConfig.dataUrl;
  });

  const maxRes = 220;
  const aspect =
    (img.naturalWidth || 100) / Math.max(1, img.naturalHeight || 100);
  const gridW =
    aspect >= 1 ? maxRes : Math.max(48, Math.round(maxRes * aspect));
  const gridH =
    aspect >= 1 ? Math.max(48, Math.round(maxRes / aspect)) : maxRes;

  const canvas = document.createElement('canvas');
  canvas.width = gridW;
  canvas.height = gridH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return [];

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, gridW, gridH);
  ctx.drawImage(img, 0, 0, gridW, gridH);

  const imgData = ctx.getImageData(0, 0, gridW, gridH).data;
  const rawGray = new Float32Array(gridW * gridH);
  for (let i = 0; i < gridW * gridH; i++) {
    const r = imgData[i * 4];
    const g = imgData[i * 4 + 1];
    const b = imgData[i * 4 + 2];
    const a = imgData[i * 4 + 3] / 255;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    rawGray[i] = lum * a + 255 * (1 - a);
  }

  const gray = preprocessGrayGrid(
    rawGray,
    gridW,
    gridH,
    imgConfig.brightness ?? 0,
    imgConfig.contrast ?? 0,
    imgConfig.blurRadius ?? (imgConfig.traceMode === 'silhouette_only' ? 1 : 0)
  );
  const minPts = Math.max(3, imgConfig.minAreaFilter ?? 6);

  const extractEdgeFn = (edgeGrid: Float32Array, edgeThresh: number) =>
    traceMarchingSquaresContours(
      edgeGrid,
      gridW,
      gridH,
      edgeThresh,
      false,
      widthMm,
      heightMm,
      imgConfig.smoothing,
      minPts
    );

  if (imgConfig.traceMode === 'pencil_realistic') {
    return buildRealisticPencilSketchPolylines(
      gray,
      gridW,
      gridH,
      widthMm,
      heightMm,
      imgConfig,
      extractEdgeFn
    );
  } else if (imgConfig.traceMode === 'contour_flow_shading') {
    return buildContourFlowShadingPolylines(
      gray,
      gridW,
      gridH,
      widthMm,
      heightMm,
      imgConfig,
      extractEdgeFn
    );
  } else if (imgConfig.traceMode === 'organic_scribble') {
    return buildOrganicScribbleShadingPolylines(
      gray,
      gridW,
      gridH,
      widthMm,
      heightMm,
      imgConfig,
      extractEdgeFn
    );
  } else if (imgConfig.traceMode === 'silhouette_only') {
    const allContours = traceMarchingSquaresContours(
      gray,
      gridW,
      gridH,
      imgConfig.threshold,
      imgConfig.invert,
      widthMm,
      heightMm,
      Math.max(1, imgConfig.smoothing),
      minPts
    );
    return filterOuterSilhouettesOnly(allContours, 1.5);
  } else if (imgConfig.traceMode === 'smart_edges') {
    const edgeField = computeSobelEdgeField(gray, gridW, gridH);
    const edgeThresh = 255 - (imgConfig.edgeSensitivity ?? 42);
    return traceMarchingSquaresContours(
      edgeField,
      gridW,
      gridH,
      edgeThresh,
      false,
      widthMm,
      heightMm,
      imgConfig.smoothing,
      minPts
    );
  } else if (imgConfig.traceMode === 'multi_tone') {
    // 3 tonal layers (Shadows, Midtones, Highlights) so photos look detailed instead of flat black & white
    const baseT = imgConfig.threshold;
    const t1 = Math.max(25, baseT - 45);
    const t2 = baseT;
    const t3 = Math.min(235, baseT + 45);
    const c1 = traceMarchingSquaresContours(
      gray,
      gridW,
      gridH,
      t1,
      imgConfig.invert,
      widthMm,
      heightMm,
      imgConfig.smoothing,
      minPts
    );
    const c2 = traceMarchingSquaresContours(
      gray,
      gridW,
      gridH,
      t2,
      imgConfig.invert,
      widthMm,
      heightMm,
      imgConfig.smoothing,
      minPts
    );
    const c3 = traceMarchingSquaresContours(
      gray,
      gridW,
      gridH,
      t3,
      imgConfig.invert,
      widthMm,
      heightMm,
      imgConfig.smoothing,
      minPts
    );
    const shadowFill = traceDarkFillLines(
      gray,
      gridW,
      gridH,
      t1,
      imgConfig.invert,
      widthMm,
      heightMm,
      imgConfig.lineSpacingMm * 1.2
    );
    return [...c3, ...c2, ...c1, ...shadowFill];
  } else if (imgConfig.traceMode === 'contours') {
    return traceMarchingSquaresContours(
      gray,
      gridW,
      gridH,
      imgConfig.threshold,
      imgConfig.invert,
      widthMm,
      heightMm,
      imgConfig.smoothing,
      minPts
    );
  } else if (imgConfig.traceMode === 'contours_and_fill') {
    const contours = traceMarchingSquaresContours(
      gray,
      gridW,
      gridH,
      imgConfig.threshold,
      imgConfig.invert,
      widthMm,
      heightMm,
      imgConfig.smoothing,
      minPts
    );
    const fill = traceDarkFillLines(
      gray,
      gridW,
      gridH,
      imgConfig.threshold,
      imgConfig.invert,
      widthMm,
      heightMm,
      imgConfig.lineSpacingMm
    );
    return [...contours, ...fill];
  } else if (imgConfig.traceMode === 'cross_hatch') {
    const contours = traceMarchingSquaresContours(
      gray,
      gridW,
      gridH,
      imgConfig.threshold,
      imgConfig.invert,
      widthMm,
      heightMm,
      imgConfig.smoothing,
      minPts
    );
    const fillH = traceDarkFillLines(
      gray,
      gridW,
      gridH,
      imgConfig.threshold,
      imgConfig.invert,
      widthMm,
      heightMm,
      imgConfig.lineSpacingMm,
      false
    );
    const fillV = traceDarkFillLines(
      gray,
      gridW,
      gridH,
      Math.max(20, imgConfig.threshold - 35),
      imgConfig.invert,
      widthMm,
      heightMm,
      imgConfig.lineSpacingMm,
      true
    );
    return [...contours, ...fillH, ...fillV];
  } else if (imgConfig.traceMode === 'halftone_hatch') {
    return traceHalftoneWavePolylines(
      gray,
      gridW,
      gridH,
      imgConfig.threshold,
      imgConfig.invert,
      widthMm,
      heightMm,
      imgConfig.lineSpacingMm
    );
  } else {
    return traceSpiralEngravingPolylines(
      gray,
      gridW,
      gridH,
      imgConfig.threshold,
      imgConfig.invert,
      widthMm,
      heightMm,
      imgConfig.lineSpacingMm
    );
  }
}

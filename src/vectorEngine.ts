import opentype, { Font, PathCommand } from 'opentype.js';
import { Point2D, Polyline, HatchMode, MoleculePassMode, StampInstance, PlotterConfig, GCodeResult, GCodeSegment } from './types';
import { buildBambuA1StartSequence } from './bambuA1StartGcode';
import {
  applyGlyphThinning,
  computeStampPressureZOffset,
  generateContinuousContourSpiralForGlyph,
  makeSolidSpiralDotPolyline,
} from './contourSpiralEngine';
import { buildMandalaLocalPolylines } from './mandalaAndImageEngine';
import { buildHandwritingLocalPolylines } from './handwritingEngine';
import spec from '../data/stamp_geometry_spec.json';

export interface LoadedFonts {
  vistoFont: Font;
  profFont: Font;
  dateFont: Font;
  cursiveFont: Font;
  handFont: Font;
}

let cachedFontsPromise: Promise<LoadedFonts> | null = null;

export async function loadLocalFonts(): Promise<LoadedFonts> {
  if (!cachedFontsPromise) {
    cachedFontsPromise = (async () => {
      const loadOne = async (relPath: string): Promise<Font> => {
        const res = await fetch(`./${relPath}`);
        if (!res.ok) throw new Error(`Falha ao carregar fonte local: ${relPath}`);
        const buf = await res.arrayBuffer();
        return opentype.parse(buf);
      };
      const [vistoFont, profFont, dateFont, cursiveFont, handFont] = await Promise.all([
        loadOne('fonts/DejaVuSans-Bold.ttf'),
        loadOne('fonts/NotoSans-SemiBold.ttf'),
        loadOne('fonts/LiberationSansNarrow-Bold.ttf'),
        loadOne('fonts/Pacifico-Regular.ttf').catch(() => loadOne('fonts/NotoSans-SemiBold.ttf')),
        loadOne('fonts/PatrickHand-Regular.ttf').catch(() => loadOne('fonts/NotoSans-SemiBold.ttf')),
      ]);
      return { vistoFont, profFont, dateFont, cursiveFont, handFont };
    })();
  }
  return cachedFontsPromise;
}

function dist(a: Point2D, b: Point2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

// Recursive subdivision of quadratic Bezier with flatness tolerance <= toleranceMm
function flattenQuadBezier(
  p0: Point2D,
  p1: Point2D,
  p2: Point2D,
  tol: number,
  out: Point2D[],
  depth = 0
) {
  // Distance of control point p1 to chord p0-p2
  const dx = p2.x - p0.x;
  const dy = p2.y - p0.y;
  const lenSq = dx * dx + dy * dy;
  let d = 0;
  if (lenSq < 1e-12) {
    d = dist(p0, p1);
  } else {
    d = Math.abs(dy * p1.x - dx * p1.y + p2.x * p0.y - p2.y * p0.x) / Math.sqrt(lenSq);
  }
  if (d <= tol || depth >= 10) {
    out.push(p2);
    return;
  }
  const p01 = { x: (p0.x + p1.x) * 0.5, y: (p0.y + p1.y) * 0.5 };
  const p12 = { x: (p1.x + p2.x) * 0.5, y: (p1.y + p2.y) * 0.5 };
  const p012 = { x: (p01.x + p12.x) * 0.5, y: (p01.y + p12.y) * 0.5 };
  flattenQuadBezier(p0, p01, p012, tol, out, depth + 1);
  flattenQuadBezier(p012, p12, p2, tol, out, depth + 1);
}

// Recursive subdivision of cubic Bezier with flatness tolerance <= toleranceMm
function flattenCubicBezier(
  p0: Point2D,
  p1: Point2D,
  p2: Point2D,
  p3: Point2D,
  tol: number,
  out: Point2D[],
  depth = 0
) {
  const dx = p3.x - p0.x;
  const dy = p3.y - p0.y;
  const lenSq = dx * dx + dy * dy;
  let d1 = 0;
  let d2 = 0;
  if (lenSq < 1e-12) {
    d1 = dist(p0, p1);
    d2 = dist(p0, p2);
  } else {
    const invLen = 1 / Math.sqrt(lenSq);
    d1 = Math.abs(dy * p1.x - dx * p1.y + p3.x * p0.y - p3.y * p0.x) * invLen;
    d2 = Math.abs(dy * p2.x - dx * p2.y + p3.x * p0.y - p3.y * p0.x) * invLen;
  }
  if (Math.max(d1, d2) <= tol || depth >= 10) {
    out.push(p3);
    return;
  }
  const p01 = { x: (p0.x + p1.x) * 0.5, y: (p0.y + p1.y) * 0.5 };
  const p12 = { x: (p1.x + p2.x) * 0.5, y: (p1.y + p2.y) * 0.5 };
  const p23 = { x: (p2.x + p3.x) * 0.5, y: (p2.y + p3.y) * 0.5 };
  const p012 = { x: (p01.x + p12.x) * 0.5, y: (p01.y + p12.y) * 0.5 };
  const p123 = { x: (p12.x + p23.x) * 0.5, y: (p12.y + p23.y) * 0.5 };
  const p0123 = { x: (p012.x + p123.x) * 0.5, y: (p012.y + p123.y) * 0.5 };
  flattenCubicBezier(p0, p01, p012, p0123, tol, out, depth + 1);
  flattenCubicBezier(p0123, p123, p23, p3, tol, out, depth + 1);
}

/**
 * Converts opentype.js commands into an array of closed polygons (contours)
 */
export function commandsToContours(
  commands: PathCommand[],
  tolMm: number,
  transformPoint: (p: Point2D) => Point2D
): Point2D[][] {
  const contours: Point2D[][] = [];
  let current: Point2D[] = [];
  let currPt: Point2D = { x: 0, y: 0 };

  const pushContour = () => {
    if (current.length >= 3) {
      // Remove duplicate closing point if identical to first
      const first = current[0];
      const last = current[current.length - 1];
      if (dist(first, last) < 1e-5 && current.length > 3) {
        current.pop();
      }
      if (current.length >= 3) {
        contours.push(current);
      }
    }
    current = [];
  };

  for (const cmd of commands) {
    if (cmd.type === 'M') {
      pushContour();
      currPt = transformPoint({ x: cmd.x, y: cmd.y });
      current.push(currPt);
    } else if (cmd.type === 'L') {
      const nextPt = transformPoint({ x: cmd.x, y: cmd.y });
      if (dist(currPt, nextPt) > 1e-6) {
        current.push(nextPt);
        currPt = nextPt;
      }
    } else if (cmd.type === 'Q') {
      const p1 = transformPoint({ x: cmd.x1, y: cmd.y1 });
      const p2 = transformPoint({ x: cmd.x, y: cmd.y });
      flattenQuadBezier(currPt, p1, p2, tolMm, current);
      currPt = p2;
    } else if (cmd.type === 'C') {
      const p1 = transformPoint({ x: cmd.x1, y: cmd.y1 });
      const p2 = transformPoint({ x: cmd.x2, y: cmd.y2 });
      const p3 = transformPoint({ x: cmd.x, y: cmd.y });
      flattenCubicBezier(currPt, p1, p2, p3, tolMm, current);
      currPt = p3;
    } else if (cmd.type === 'Z') {
      pushContour();
    }
  }
  pushContour();
  return contours;
}

/**
 * Builds contours for a text string using cap-height scaling, horizontal scale, and tracking.
 * Returns array of glyph contour groups (each glyph or text block is Point2D[][], preserving even-odd holes).
 */
export function buildTextContours(
  font: Font,
  text: string,
  capHeightMm: number,
  scaleX: number,
  trackingMm: number,
  tolMm: number,
  fixedCapUnits?: number,
  fixedTopYUnits?: number
): {
  contours: Point2D[][];
  glyphGroups: Point2D[][][];
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  capUnits: number;
  topYUnits: number;
} {
  const allRawContours: Point2D[][] = [];
  const rawGlyphGroups: Point2D[][][] = [];
  let cursorX = 0;

  // Approximate unitScale for subdivision tolerance & tracking
  const refCap = fixedCapUnits || font.tables.os2?.sCapHeight || font.ascender || 1493;
  const approxScale = capHeightMm / refCap;
  const tolUnits = Math.max(1, tolMm / approxScale);
  const trackingUnits = trackingMm / approxScale;

  const glyphs = font.stringToGlyphs(text);
  for (let i = 0; i < glyphs.length; i++) {
    const glyph = glyphs[i];
    if (i > 0) {
      const kern = font.getKerningValue(glyphs[i - 1], glyph);
      cursorX += kern * scaleX;
    }

    const rawPath = glyph.getPath(0, 0, font.unitsPerEm);
    const glyphOriginX = cursorX;
    const glyphContours = commandsToContours(rawPath.commands, tolUnits, (pt) => ({
      x: glyphOriginX + pt.x * scaleX,
      y: pt.y,
    }));
    allRawContours.push(...glyphContours);
    if (glyphContours.length > 0) {
      rawGlyphGroups.push(glyphContours);
    }

    const adv = (glyph.advanceWidth || 0) * scaleX;
    cursorX += adv + (i < glyphs.length - 1 ? trackingUnits : 0);
  }

  let rawMinX = Infinity, rawMinY = Infinity, rawMaxX = -Infinity, rawMaxY = -Infinity;
  for (const c of allRawContours) {
    for (const p of c) {
      if (p.x < rawMinX) rawMinX = p.x;
      if (p.y < rawMinY) rawMinY = p.y;
      if (p.x > rawMaxX) rawMaxX = p.x;
      if (p.y > rawMaxY) rawMaxY = p.y;
    }
  }
  if (!isFinite(rawMinX) || rawMaxY <= rawMinY) {
    return {
      contours: [],
      glyphGroups: [],
      minX: 0,
      minY: 0,
      maxX: 0,
      maxY: 0,
      capUnits: refCap,
      topYUnits: 0,
    };
  }

  const capUnits = fixedCapUnits ?? (rawMaxY - rawMinY);
  const topYUnits = fixedTopYUnits ?? rawMinY;
  const unitScale = capHeightMm / capUnits;

  // Now re-run with exact trackingUnits if capUnits differed from approx
  const exactTrackingUnits = trackingMm / unitScale;
  if (Math.abs(exactTrackingUnits - trackingUnits) > 0.01 && glyphs.length > 1) {
    allRawContours.length = 0;
    rawGlyphGroups.length = 0;
    cursorX = 0;
    for (let i = 0; i < glyphs.length; i++) {
      const glyph = glyphs[i];
      if (i > 0) {
        const kern = font.getKerningValue(glyphs[i - 1], glyph);
        cursorX += kern * scaleX;
      }
      const rawPath = glyph.getPath(0, 0, font.unitsPerEm);
      const glyphOriginX = cursorX;
      const glyphContours = commandsToContours(rawPath.commands, tolUnits, (pt) => ({
        x: glyphOriginX + pt.x * scaleX,
        y: pt.y,
      }));
      allRawContours.push(...glyphContours);
      if (glyphContours.length > 0) {
        rawGlyphGroups.push(glyphContours);
      }
      const adv = (glyph.advanceWidth || 0) * scaleX;
      cursorX += adv + (i < glyphs.length - 1 ? exactTrackingUnits : 0);
    }
  }

  const scalePt = (p: Point2D): Point2D => ({
    x: (p.x - rawMinX) * unitScale,
    y: (p.y - topYUnits) * unitScale,
  });

  const scaledContours = allRawContours.map((c) => c.map(scalePt));
  const scaledGlyphGroups = rawGlyphGroups.map((grp) =>
    grp.map((c) => c.map(scalePt))
  );

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const c of scaledContours) {
    for (const p of c) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
  }

  return {
    contours: scaledContours,
    glyphGroups: scaledGlyphGroups,
    minX,
    minY,
    maxX,
    maxY,
    capUnits,
    topYUnits,
  };
}

/**
 * Generates even-odd scanline hatch segments inside a multi-contour polygon (preserving internal holes like O, P, a, 0, 6, 8, 9).
 */
export function generateScanlineHatch(
  contours: Point2D[][],
  spacingMm: number,
  angleDeg: number
): Polyline[] {
  if (contours.length === 0 || spacingMm <= 0.01) return [];

  const rad = (-angleDeg * Math.PI) / 180;
  const cosA = Math.cos(rad);
  const sinA = Math.sin(rad);
  const cosInv = Math.cos(-rad);
  const sinInv = Math.sin(-rad);

  const rotate = (p: Point2D): Point2D => ({
    x: p.x * cosA - p.y * sinA,
    y: p.x * sinA + p.y * cosA,
  });

  const unrotate = (p: Point2D): Point2D => ({
    x: p.x * cosInv - p.y * sinInv,
    y: p.x * sinInv + p.y * cosInv,
  });

  const rotContours = contours.map((c) => c.map(rotate));

  let minY = Infinity;
  let maxY = -Infinity;
  for (const c of rotContours) {
    for (const p of c) {
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
  }
  if (!isFinite(minY) || maxY <= minY) return [];

  const hatchLines: Polyline[] = [];
  // Align scanlines to multiples of spacingMm with tiny offset to avoid exact vertex hits
  const startIdx = Math.ceil(minY / spacingMm);
  const endIdx = Math.floor(maxY / spacingMm);

  for (let idx = startIdx; idx <= endIdx; idx++) {
    const yScan = idx * spacingMm + 1e-5;
    const xHits: number[] = [];

    for (const poly of rotContours) {
      const n = poly.length;
      for (let i = 0; i < n; i++) {
        const p1 = poly[i];
        const p2 = poly[(i + 1) % n];
        if ((p1.y <= yScan && p2.y > yScan) || (p2.y <= yScan && p1.y > yScan)) {
          const t = (yScan - p1.y) / (p2.y - p1.y);
          const xHit = p1.x + t * (p2.x - p1.x);
          xHits.push(xHit);
        }
      }
    }

    if (xHits.length >= 2) {
      xHits.sort((a, b) => a - b);
      // Even-odd rule: pair [0,1], [2,3], ...
      for (let k = 0; k + 1 < xHits.length; k += 2) {
        const x1 = xHits[k];
        const x2 = xHits[k + 1];
        if (x2 - x1 > 0.03) {
          const ptA = unrotate({ x: x1, y: yScan });
          const ptB = unrotate({ x: x2, y: yScan });
          hatchLines.push({
            points: [ptA, ptB],
            closed: false,
            kind: 'hatch',
          });
        }
      }
    }
  }

  return hatchLines;
}

/**
 * Generates an offset polyline for double-pass serotonin molecule option
 */
function offsetOpenPolyline(pts: Point2D[], offsetMm: number): Point2D[] {
  if (pts.length < 2) return pts;
  const out: Point2D[] = [];
  for (let i = 0; i < pts.length; i++) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    out.push({ x: pts[i].x + nx * offsetMm, y: pts[i].y + ny * offsetMm });
  }
  return out;
}

function makeCirclePolyline(cx: number, cy: number, r: number, segments = 16): Polyline {
  const pts: Point2D[] = [];
  for (let i = 0; i <= segments; i++) {
    const ang = (i / segments) * Math.PI * 2;
    pts.push({
      x: cx + Math.cos(ang) * r,
      y: cy + Math.sin(ang) * r,
    });
  }
  return {
    points: pts,
    closed: true,
    kind: 'molecule',
    group: 'molecule',
  };
}

/**
 * Builds the serotonin molecule vector polylines in local stamp coordinates (top-left origin, Y down).
 */
export function buildSerotoninMolecule(passMode: MoleculePassMode): Polyline[] {
  const mol = spec.molecula_serotonina;
  const polylines: Polyline[] = [];

  // 1. Hexagon closed loop
  const hexPts: Point2D[] = mol.hexagon_vertices_mm.map(([x, y]) => ({ x, y }));
  hexPts.push({ ...hexPts[0] });
  polylines.push({ points: hexPts, closed: true, kind: 'molecule', group: 'molecule' });

  // 2. Pentagon open chain
  const pentPts: Point2D[] = mol.pentagon_open_chain_mm.map(([x, y]) => ({ x, y }));
  polylines.push({ points: pentPts, closed: false, kind: 'molecule', group: 'molecule' });

  // 3. OH branch
  const ohPts: Point2D[] = mol.oh_branch_mm.map(([x, y]) => ({ x, y }));
  polylines.push({ points: ohPts, closed: false, kind: 'molecule', group: 'molecule' });

  // 4. Ethylamine chain
  const ethPts: Point2D[] = mol.ethylamine_chain_mm.map(([x, y]) => ({ x, y }));
  polylines.push({ points: ethPts, closed: false, kind: 'molecule', group: 'molecule' });

  // If double pass is enabled, add offset pass (0.125mm inset/outset = 0.25mm total separation)
  if (passMode === 'double') {
    const hexCenter = { x: 3.62, y: 5.33 };
    const hexInner = mol.hexagon_vertices_mm.map(([x, y]) => {
      const dx = x - hexCenter.x;
      const dy = y - hexCenter.y;
      const len = Math.hypot(dx, dy) || 1;
      const scale = Math.max(0.5, (len - 0.25) / len);
      return { x: hexCenter.x + dx * scale, y: hexCenter.y + dy * scale };
    });
    hexInner.push({ ...hexInner[0] });
    polylines.push({ points: hexInner, closed: true, kind: 'molecule', group: 'molecule' });
    polylines.push({ points: offsetOpenPolyline(pentPts, 0.22), closed: false, kind: 'molecule', group: 'molecule' });
    polylines.push({ points: offsetOpenPolyline(ohPts, 0.22), closed: false, kind: 'molecule', group: 'molecule' });
    polylines.push({ points: offsetOpenPolyline(ethPts, 0.22), closed: false, kind: 'molecule', group: 'molecule' });
  }

  // 5. Solid filled spiral dots at -OH and -NH2 terminals (r = 0.36 mm spiraling continuously down to r = 0.00 mm so there is NEVER a hole in the middle!)
  for (const term of [mol.oh_terminal_dot_mm, mol.nh2_terminal_dot_mm]) {
    polylines.push(makeSolidSpiralDotPolyline(term.cx, term.cy, 0.36, 0.13));
  }

  return polylines;
}

/**
 * Generates all local polylines (contours + hatch + molecule) AND SVG contour paths for a single stamp.
 */
export function buildSingleStampLocalGeometry(
  fonts: LoadedFonts,
  stamp: Pick<StampInstance, 'dezenaDia' | 'unidadeDia' | 'mes' | 'ano'>,
  hatchMode: HatchMode,
  hatchSpacingMm: number,
  hatchAngleDeg: number,
  bezierToleranceMm: number,
  moleculePassMode: MoleculePassMode,
  letterThinningMm = 0.09
): {
  polylines: Polyline[];
  glyphContours: Point2D[][][];
} {
  const glyphContours: Point2D[][][] = [];
  const polylines: Polyline[] = [];

  // Helper to process a text block positioned either by left X or center X
  const addTextBlock = (
    font: Font,
    text: string,
    capHeightMm: number,
    scaleX: number,
    trackingMm: number,
    posMode: { type: 'left'; x: number; yTop: number } | { type: 'center_slot'; centerX: number; yTop: number },
    fixedCapUnits?: number,
    fixedTopYUnits?: number
  ) => {
    if (!text.trim()) return;
    const raw = buildTextContours(
      font,
      text,
      capHeightMm,
      scaleX,
      trackingMm,
      bezierToleranceMm,
      fixedCapUnits,
      fixedTopYUnits
    );
    let dx = 0;
    const dy = posMode.yTop;
    if (posMode.type === 'left') {
      // Align left edge of bounding box to spec x
      dx = posMode.x - raw.minX;
    } else {
      const rawCenterX = (raw.minX + raw.maxX) * 0.5;
      dx = posMode.centerX - rawCenterX;
    }

    // Process LETTER BY LETTER (glyph by glyph) so the pen finishes each letter completely before moving to the next letter!
    for (const glyphGrp of raw.glyphGroups) {
      const shiftedGlyph = glyphGrp.map((c) =>
        c.map((p) => ({ x: p.x + dx, y: p.y + dy }))
      );

      // Apply wall thinning to compensate for physical pen tip width
      const thinnedGlyph = applyGlyphThinning(shiftedGlyph, letterThinningMm);
      glyphContours.push(thinnedGlyph);

      if (hatchMode === 'contorno_concentrico_continuo') {
        // Continuous concentric contour spiral per letter (e.g., smaller and smaller V's without lifting the pen!)
        const spiralPolys = generateContinuousContourSpiralForGlyph(
          shiftedGlyph,
          hatchSpacingMm,
          letterThinningMm
        );
        polylines.push(...spiralPolys);
      } else {
        // Traditional modes (contour + scanline hatch, contour only, hatch only), also grouped letter-by-letter
        if (hatchMode === 'apenas_contorno' || hatchMode === 'contorno_mais_hatch') {
          for (const c of thinnedGlyph) {
            if (c.length >= 3) {
              const closedPts = [...c, { ...c[0] }];
              polylines.push({
                points: closedPts,
                closed: true,
                kind: 'contour',
              });
            }
          }
        }
        if (hatchMode === 'apenas_hatch' || hatchMode === 'contorno_mais_hatch') {
          const hatches = generateScanlineHatch(thinnedGlyph, hatchSpacingMm, -hatchAngleDeg);
          polylines.push(...hatches);
        }
      }
    }
  };

  // 1. Fixed text: "VISTO!"
  const vSpec = spec.textos_fixos.visto;
  addTextBlock(
    fonts.vistoFont,
    vSpec.texto,
    vSpec.cap_height_mm,
    vSpec.escala_horizontal,
    vSpec.tracking_mm,
    { type: 'left', x: vSpec.posicao_local_mm.x, yTop: vSpec.posicao_local_mm.y_top }
  );

  // 2. Fixed text: "Profª Maisa" (calibrated against 'Prof Maisa' bbox height so y_top=4.2 aligns with P top and 's'/'a' bottom reaches 6.85)
  const pSpec = spec.textos_fixos.professora;
  const pRef = buildTextContours(fonts.profFont, 'Prof Maisa', pSpec.cap_height_mm, 1.0, 0, bezierToleranceMm);
  addTextBlock(
    fonts.profFont,
    pSpec.texto,
    pSpec.cap_height_mm,
    pSpec.escala_horizontal,
    pSpec.tracking_mm,
    { type: 'left', x: pSpec.posicao_local_mm.x, yTop: pSpec.posicao_local_mm.y_top },
    pRef.capUnits,
    pRef.topYUnits
  );

  // 3. Dynamic date slots: dezena_dia, unidade_dia, mes, ano (calibrated against '0' height so all slots share uniform baseline)
  const dSpec = spec.linha_data_dinamica;
  const zeroRef = buildTextContours(fonts.dateFont, '0', dSpec.cap_height_mm, dSpec.escala_horizontal, 0, bezierToleranceMm);
  const slots: Array<{ text: string; centerX: number }> = [
    { text: stamp.dezenaDia, centerX: dSpec.slots_centros_x_mm.dezena_dia },
    { text: stamp.unidadeDia, centerX: dSpec.slots_centros_x_mm.unidade_dia },
    { text: stamp.mes, centerX: dSpec.slots_centros_x_mm.mes },
    { text: stamp.ano, centerX: dSpec.slots_centros_x_mm.ano },
  ];

  for (const slot of slots) {
    addTextBlock(
      fonts.dateFont,
      slot.text,
      dSpec.cap_height_mm,
      dSpec.escala_horizontal,
      dSpec.tracking_mm,
      { type: 'center_slot', centerX: slot.centerX, yTop: dSpec.y_top_mm },
      zeroRef.capUnits,
      zeroRef.topYUnits
    );
  }

  // 4. Serotonin molecule
  const molPolylines = buildSerotoninMolecule(moleculePassMode);
  polylines.push(...molPolylines);

  return { polylines, glyphContours };
}

/**
 * Nearest-neighbor stroke ordering with open polyline reversal
 */
export function optimizePolylinesNearestNeighbor(
  polylines: Polyline[],
  startPt: Point2D
): Polyline[] {
  if (polylines.length <= 1) return polylines;

  const remaining = polylines.map((p) => ({
    ...p,
    points: [...p.points],
  }));
  const ordered: Polyline[] = [];
  let curr = startPt;

  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestDistSq = Infinity;
    let reverseBest = false;

    for (let i = 0; i < remaining.length; i++) {
      const poly = remaining[i];
      const pts = poly.points;
      if (pts.length === 0) continue;

      const pStart = pts[0];
      const dStartSq = (pStart.x - curr.x) ** 2 + (pStart.y - curr.y) ** 2;
      if (dStartSq < bestDistSq) {
        bestDistSq = dStartSq;
        bestIdx = i;
        reverseBest = false;
      }

      if (!poly.closed && pts.length > 1) {
        const pEnd = pts[pts.length - 1];
        const dEndSq = (pEnd.x - curr.x) ** 2 + (pEnd.y - curr.y) ** 2;
        if (dEndSq < bestDistSq) {
          bestDistSq = dEndSq;
          bestIdx = i;
          reverseBest = true;
        }
      }
    }

    const chosen = remaining.splice(bestIdx, 1)[0];
    if (reverseBest) {
      chosen.points.reverse();
    }
    ordered.push(chosen);
    curr = chosen.points[chosen.points.length - 1];
  }

  return ordered;
}

/**
 * Returns the unscaled local width & height (in mm) for any item (stamp, mandala, image, or handwriting).
 */
export function getItemLocalSizeMm(stamp: StampInstance): { w: number; h: number } {
  const kind = stamp.kind || 'stamp';
  if (kind === 'mandala') {
    return {
      w: stamp.widthMm || 65,
      h: stamp.heightMm || 65,
    };
  }
  if (kind === 'image') {
    return {
      w: stamp.widthMm || 60,
      h: stamp.heightMm || 60,
    };
  }
  if (kind === 'handwriting') {
    return {
      w: stamp.widthMm || 75,
      h: stamp.heightMm || 28,
    };
  }
  return {
    w: spec.dimensoes_totais_1to1_mm.largura_arte, // 29.0
    h: spec.dimensoes_totais_1to1_mm.altura_total_arte, // 15.05
  };
}

/**
 * Memoization cache for local geometry so moving items (xMm, yMm, rotationDeg)
 * NEVER recomputes text glyph contours, mandala rings, handwriting, or image vectors!
 */
const localGeometryCache = new Map<
  string,
  {
    polylines: Polyline[];
    glyphContours: Point2D[][][];
    computedWidthMm?: number;
    computedHeightMm?: number;
  }
>();

function getLocalGeometryCacheKey(
  stamp: StampInstance,
  config: PlotterConfig
): string {
  const kind = stamp.kind || 'stamp';
  const size = getItemLocalSizeMm(stamp);
  if (kind === 'mandala') {
    const mc = stamp.mandalaConfig;
    return `mandala|${size.w}|${size.h}|${mc?.preset}|${mc?.petals}|${mc?.rings}|${mc?.detailLevel}|${mc?.innerStar}|${mc?.outerDots}`;
  }
  if (kind === 'image') {
    const ic = stamp.imageConfig;
    const polyLen = ic?.cachedLocalPolylines?.length || 0;
    return `image|${stamp.id}|${size.w}|${size.h}|${ic?.fileName}|${ic?.traceMode}|${ic?.threshold}|${ic?.edgeSensitivity}|${ic?.brightness}|${ic?.contrast}|${ic?.blurRadius}|${ic?.autoRemoveBackground}|${ic?.shadingLayersCount}|${ic?.pencilZPressureEnabled}|${ic?.invert}|${ic?.lineSpacingMm}|${ic?.smoothing}|${polyLen}`;
  }
  if (kind === 'handwriting') {
    const hc = stamp.handwritingConfig;
    return `hand|${hc?.text}|${hc?.fontStyle}|${hc?.fillStyle}|${hc?.fontSizeMm}|${hc?.lineSpacingMult}|${hc?.letterSpacingMm}|${hc?.slantDeg}|${hc?.connectCursiveLetters}|${hc?.humanPerfectionPct}|${hc?.baselineWaveMm}|${hc?.sizeJitterPct}|${hc?.angleJitterDeg}|${hc?.tremorAmplitudeMm}|${hc?.tremorFrequency}|${hc?.randomSeed}|${hc?.notebookRuledLines}|${hc?.underlineFlourish}|${hc?.frameStyle}`;
  }
  return `stamp|${stamp.dezenaDia}|${stamp.unidadeDia}|${stamp.mes}|${stamp.ano}|${config.hatchMode}|${config.hatchSpacingMm}|${config.hatchAngleDeg}|${config.bezierToleranceMm}|${config.moleculePassMode}|${config.letterThinningMm ?? 0.09}`;
}

export function getCachedItemLocalGeometry(
  fonts: LoadedFonts,
  stamp: StampInstance,
  config: PlotterConfig
): {
  polylines: Polyline[];
  glyphContours: Point2D[][][];
  computedWidthMm?: number;
  computedHeightMm?: number;
} {
  const key = getLocalGeometryCacheKey(stamp, config);
  const cached = localGeometryCache.get(key);
  if (cached) return cached;

  const kind = stamp.kind || 'stamp';
  const size = getItemLocalSizeMm(stamp);
  let computed: {
    polylines: Polyline[];
    glyphContours: Point2D[][][];
    computedWidthMm?: number;
    computedHeightMm?: number;
  };

  if (kind === 'mandala') {
    const mc = stamp.mandalaConfig || {
      preset: 'sacred_lotus',
      petals: 12,
      rings: 5,
      detailLevel: 2,
      innerStar: true,
      outerDots: true,
    };
    computed = {
      polylines: buildMandalaLocalPolylines(size.w, size.h, mc),
      glyphContours: [],
    };
  } else if (kind === 'image') {
    computed = {
      polylines: stamp.imageConfig?.cachedLocalPolylines || [],
      glyphContours: [],
    };
  } else if (kind === 'handwriting') {
    const hc = stamp.handwritingConfig || {
      text: 'hello',
      fontStyle: 'cursive_connected_hello',
      fillStyle: 'single_stroke',
      fontSizeMm: 11,
      lineSpacingMult: 1.45,
      letterSpacingMm: 0.0,
      slantDeg: 4,
      connectCursiveLetters: true,
      humanPerfectionPct: 88,
      baselineWaveMm: 0.35,
      sizeJitterPct: 8,
      angleJitterDeg: 4,
      tremorAmplitudeMm: 0.09,
      tremorFrequency: 1.8,
      randomSeed: 42,
      notebookRuledLines: false,
      underlineFlourish: true,
      frameStyle: 'none',
    };
    const hwRes = buildHandwritingLocalPolylines(
      {
        cursiveFont: fonts.cursiveFont,
        handFont: fonts.handFont,
        cleanFont: fonts.profFont,
        boldFont: fonts.vistoFont,
      },
      hc
    );
    computed = {
      polylines: hwRes.polylines,
      glyphContours: [],
      computedWidthMm: hwRes.computedWidthMm,
      computedHeightMm: hwRes.computedHeightMm,
    };
  } else {
    computed = buildSingleStampLocalGeometry(
      fonts,
      stamp,
      config.hatchMode,
      config.hatchSpacingMm,
      config.hatchAngleDeg,
      config.bezierToleranceMm,
      config.moleculePassMode,
      config.letterThinningMm ?? 0.09
    );
  }

  if (localGeometryCache.size > 100) {
    const firstKey = localGeometryCache.keys().next().value;
    if (firstKey) localGeometryCache.delete(firstKey);
  }
  localGeometryCache.set(key, computed);
  return computed;
}

/**
 * Transforms local item point (0..totalW mm, 0..totalH mm, top-left origin, Y down)
 * into 2D plotter coordinates (bottom-left origin, Y up), applying mirrorX/mirrorY, scale, rotation, item origin, and pen offset.
 */
export function localToPlotterPoint(
  ptLocal: Point2D,
  stamp: StampInstance,
  config: PlotterConfig,
  overrideLocalSize?: { w: number; h: number }
): Point2D {
  const { w: totalW, h: totalH } = overrideLocalSize || getItemLocalSizeMm(stamp);
  const scale = config.globalScalePct / 100;

  const lx = stamp.mirrorX ? totalW - ptLocal.x : ptLocal.x;
  const ly = stamp.mirrorY ? totalH - ptLocal.y : ptLocal.y;

  // Convert local Y-down to local Y-up first:
  let xRel = lx * scale;
  let yRel = (totalH - ly) * scale;

  if (Math.abs(stamp.rotationDeg) > 1e-4) {
    const cx = totalW * scale * 0.5;
    const cy = totalH * scale * 0.5;
    const rad = (stamp.rotationDeg * Math.PI) / 180;
    const cosR = Math.cos(rad);
    const sinR = Math.sin(rad);
    const dx = xRel - cx;
    const dy = yRel - cy;
    xRel = cx + dx * cosR - dy * sinR;
    yRel = cy + dx * sinR + dy * cosR;
  }

  return {
    x: stamp.xMm + config.penOffsetXMm + xRel,
    y: stamp.yMm + config.penOffsetYMm + yRel,
    zOffset: ptLocal.zOffset,
    toneDarkness: ptLocal.toneDarkness,
  };
}

/**
 * Ultra-fast (60 FPS) preview segment builder for live dragging & editing on the bed
 * WITHOUT building G-Code strings, Dry-Run strings, or SVG strings!
 */
export function buildFastPreviewSegments(
  fonts: LoadedFonts,
  stamps: StampInstance[],
  config: PlotterConfig
): GCodeSegment[] {
  const activeStamps = stamps.filter((s) => s.enabled);
  const segments: GCodeSegment[] = [];
  const firstStamp = activeStamps[0];
  const originX = firstStamp ? firstStamp.xMm + config.penOffsetXMm : 50;
  const originY = firstStamp ? firstStamp.yMm + config.penOffsetYMm : 50;
  let currPt: Point2D = { x: originX, y: originY };
  let strokeIndex = 0;

  for (const stamp of activeStamps) {
    const localGeom = getCachedItemLocalGeometry(fonts, stamp, config);
    const overrideSize =
      localGeom.computedWidthMm && localGeom.computedHeightMm
        ? { w: localGeom.computedWidthMm, h: localGeom.computedHeightMm }
        : undefined;
    const passes = Math.max(1, Math.min(3, stamp.passesCount || 1));
    for (let pass = 0; pass < passes; pass++) {
      for (const poly of localGeom.polylines) {
        if (poly.points.length < 2) continue;
        const startPt = localToPlotterPoint(
          poly.points[0],
          stamp,
          config,
          overrideSize
        );
        segments.push({
          type: 'G0',
          from: currPt,
          to: startPt,
          lengthMm: dist(currPt, startPt),
          strokeIndex,
        });
        currPt = startPt;
        for (let i = 1; i < poly.points.length; i++) {
          const nextPt = localToPlotterPoint(
            poly.points[i],
            stamp,
            config,
            overrideSize
          );
          segments.push({
            type: 'G1',
            from: currPt,
            to: nextPt,
            lengthMm: dist(currPt, nextPt),
            strokeIndex,
            toneDarkness: nextPt.toneDarkness ?? poly.toneDarkness,
          });
          currPt = nextPt;
        }
        strokeIndex++;
      }
    }
  }

  return segments;
}

/**
 * Generates complete G-Code, Dry-Run G-Code, SVG 1:1, and animation segments for all enabled stamps/mandalas/images/handwriting on the sheet.
 */
export function generateCompletePlotterOutput(
  fonts: LoadedFonts,
  stamps: StampInstance[],
  config: PlotterConfig
): GCodeResult {
  const activeStamps = stamps.filter((s) => s.enabled);
  const allPlotterPolylines: Polyline[] = [];

  // For SVG export
  const svgGroups: string[] = [];

  for (const stamp of activeStamps) {
    const localGeom = getCachedItemLocalGeometry(fonts, stamp, config);
    const overrideSize =
      localGeom.computedWidthMm && localGeom.computedHeightMm
        ? { w: localGeom.computedWidthMm, h: localGeom.computedHeightMm }
        : undefined;

    const mappedPolylines: Polyline[] = localGeom.polylines.map((poly) => ({
      ...poly,
      points: poly.points.map((pt) =>
        localToPlotterPoint(pt, stamp, config, overrideSize)
      ),
    }));

    const startOrigin = {
      x: stamp.xMm + config.penOffsetXMm,
      y: stamp.yMm + config.penOffsetYMm,
    };

    const kind = stamp.kind || 'stamp';
    // In continuous concentric contour mode on stamps or connected cursive handwriting, keep exact writing order!
    const shouldOptimize =
      config.optimizeNearestNeighbor &&
      kind !== 'handwriting' &&
      (kind !== 'stamp' || config.hatchMode !== 'contorno_concentrico_continuo');

    const singlePassPolys = shouldOptimize
      ? optimizePolylinesNearestNeighbor(mappedPolylines, startOrigin)
      : mappedPolylines;

    const passes = Math.max(1, Math.min(3, stamp.passesCount || 1));
    const finalPolys: Polyline[] = [];
    for (let pass = 0; pass < passes; pass++) {
      finalPolys.push(...singlePassPolys);
    }

    allPlotterPolylines.push(...finalPolys);

    // Build SVG paths for this stamp in 1:1 mm
    const pathStrings: string[] = [];
    for (const poly of finalPolys) {
      if (poly.points.length < 2) continue;
      const d = poly.points
        .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(3)} ${(config.bedHeightMm - p.y).toFixed(3)}`)
        .join(' ');
      const color = poly.kind === 'molecule' ? '#0f172a' : poly.kind === 'contour' ? '#1e293b' : '#2563eb';
      const width = poly.kind === 'molecule' ? 0.35 : 0.22;
      pathStrings.push(`<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" />`);
    }
    svgGroups.push(`<g id="stamp_${stamp.id}">${pathStrings.join('\n    ')}</g>`);
  }

  // Compute bounding box in plotter space
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const poly of allPlotterPolylines) {
    for (const p of poly.points) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
  }
  if (!isFinite(minX)) {
    minX = 0; minY = 0; maxX = 0; maxY = 0;
  }

  const firstStamp = activeStamps[0];
  const dateTitle = firstStamp
    ? `${firstStamp.dezenaDia}${firstStamp.unidadeDia} ${firstStamp.mes} ${firstStamp.ano}`
    : 'Sem Data';
  const originX = firstStamp ? firstStamp.xMm + config.penOffsetXMm : 50;
  const originY = firstStamp ? firstStamp.yMm + config.penOffsetYMm : 50;

  const lines: string[] = [];
  lines.push('; ========================================================');
  lines.push('; StampPlotter G-Code - Gerador Vetorial 1:1');
  lines.push(`; Carimbo: VISTO! Profª Maisa | Data: ${dateTitle} (${activeStamps.length} carimbo(s))`);
  lines.push(
    `; Modo: Plotter 2D (${config.penMode === 'z_axis' ? 'Eixo Z' : 'Servo M3'}) | ${config.hatchMode} ${config.hatchAngleDeg}deg (${config.hatchSpacingMm}mm)`
  );
  lines.push(
    `; Origem na mesa: X=${originX.toFixed(2)} mm, Y=${originY.toFixed(2)} mm | Escala: ${config.globalScalePct}%`
  );
  lines.push('; SEM extrusao (E) e SEM aquecimento (M104/M140 = 0)');
  lines.push('; ========================================================');
  lines.push('G21 ; Unidades em milimetros');
  lines.push('G90 ; Coordenadas absolutas');

  const wBox = Math.max(0, maxX - minX);
  const hBox = Math.max(0, maxY - minY);

  if (config.penMode === 'z_axis') {
    if (
      config.autoHomeBeforePlot &&
      (config.homeMode === 'BAMBU_A1_SAFE_QUICK' ||
        config.homeMode === 'BAMBU_A1_NATIVE_PLOTTER' ||
        config.homeMode === 'BAMBU_A1_FULL_RAW')
    ) {
      lines.push(...buildBambuA1StartSequence(config, minX, minY, wBox, hBox));
    } else {
      lines.push('M104 S0 ; Garante bico desligado');
      lines.push('M140 S0 ; Garante mesa desligada');
      if (config.autoHomeBeforePlot && config.homeMode !== 'NONE') {
        lines.push('; --- Sequencia de Homing Inicial (Bambu Lab A1 / Plotter) ---');
        lines.push(`G0 Z${config.zSafeTravelMm.toFixed(2)} F${config.feedrateZMmMin} ; Sobe eixo Z antes do Homing para proteger a caneta`);
        if (config.homeMode === 'G28_SAFE_Z') {
          lines.push('G28 X Y ; Faz Homing de X e Y primeiro');
          lines.push('G28 Z ; Faz Homing do eixo Z');
        } else {
          lines.push('G28 X Y ; Faz Homing apenas de X e Y (mantem Z calibrado na caneta)');
        }
      }
      lines.push(`G0 Z${config.zSafeTravelMm.toFixed(2)} F${config.feedrateZMmMin} ; Sobe caneta para altura segura (${config.zSafeTravelMm.toFixed(2)}mm)`);
    }
  } else {
    lines.push(`${config.servoCmdUp} ; Levanta caneta (Servo)`);
    lines.push(`G4 P${(config.dwellMs / 1000).toFixed(2)}`);
    if (config.autoHomeBeforePlot && config.homeMode !== 'NONE') {
      lines.push('G28 X Y ; Homing X e Y');
    }
  }

  lines.push(`G0 X${originX.toFixed(3)} Y${originY.toFixed(3)} F${config.feedrateTravelMmMin} ; Vai para origem do carimbo`);
  lines.push('');

  const segments: GCodeSegment[] = [];
  let currPt: Point2D = { x: originX, y: originY };
  let drawDistanceMm = 0;
  let travelDistanceMm = 0;
  let penLifts = 0;
  let strokeIndex = 0;

  const emitPenUp = () => {
    if (config.penMode === 'z_axis') {
      lines.push(`G0 Z${config.zPenUpMm.toFixed(2)} F${config.feedrateZMmMin}`);
    } else {
      lines.push(config.servoCmdUp);
      if (config.dwellMs > 0) lines.push(`G4 P${(config.dwellMs / 1000).toFixed(3)}`);
    }
    penLifts++;
  };

  const emitPenDown = (pt?: Point2D, polyTone?: number) => {
    if (config.penMode === 'z_axis') {
      const tone = pt?.toneDarkness ?? polyTone;
      if (tone !== undefined) {
        // Realistic Pencil Tonal Z-Pressure: lighter tones (tone -> 0) stay slightly higher (+0.02..+0.24mm), deep shadows (tone -> 1) press down at zPenDownMm!
        const maxLift = Math.max(0.08, config.stampZVariationMm ?? 0.20);
        const zToneOffset = (1 - Math.max(0.1, Math.min(1, tone))) * maxLift;
        const targetZ = config.zPenDownMm + zToneOffset;
        lines.push(`G1 Z${targetZ.toFixed(3)} F${config.feedrateZMmMin}`);
      } else {
        const zWave =
          config.stampEffectEnabled && pt
            ? computeStampPressureZOffset(pt.x, pt.y, config.stampZVariationMm ?? 0.18)
            : 0;
        const targetZ = config.zPenDownMm + zWave;
        lines.push(`G1 Z${targetZ.toFixed(3)} F${config.feedrateZMmMin}`);
      }
    } else {
      lines.push(config.servoCmdDown);
      if (config.dwellMs > 0) lines.push(`G4 P${(config.dwellMs / 1000).toFixed(3)}`);
    }
  };

  for (const poly of allPlotterPolylines) {
    if (poly.points.length < 2) continue;
    const startPt = poly.points[0];

    emitPenUp();
    lines.push(`G0 X${startPt.x.toFixed(3)} Y${startPt.y.toFixed(3)} F${config.feedrateTravelMmMin}`);

    const dTravel = dist(currPt, startPt);
    travelDistanceMm += dTravel;
    segments.push({
      type: 'G0',
      from: { ...currPt },
      to: { ...startPt },
      lengthMm: dTravel,
      strokeIndex,
    });
    currPt = startPt;

    emitPenDown(startPt, poly.toneDarkness);
    for (let i = 1; i < poly.points.length; i++) {
      const nextPt = poly.points[i];
      const ptTone = nextPt.toneDarkness ?? poly.toneDarkness;
      if (config.penMode === 'z_axis' && ptTone !== undefined) {
        const maxLift = Math.max(0.08, config.stampZVariationMm ?? 0.20);
        const zToneOffset = (1 - Math.max(0.1, Math.min(1, ptTone))) * maxLift;
        const targetZ = config.zPenDownMm + zToneOffset;
        lines.push(
          `G1 X${nextPt.x.toFixed(3)} Y${nextPt.y.toFixed(3)} Z${targetZ.toFixed(3)} F${config.feedrateDrawMmMin}`
        );
      } else if (
        config.penMode === 'z_axis' &&
        config.stampEffectEnabled &&
        (config.stampZVariationMm ?? 0.18) > 0.001
      ) {
        const zWave = computeStampPressureZOffset(
          nextPt.x,
          nextPt.y,
          config.stampZVariationMm ?? 0.18
        );
        const targetZ = config.zPenDownMm + zWave;
        lines.push(
          `G1 X${nextPt.x.toFixed(3)} Y${nextPt.y.toFixed(3)} Z${targetZ.toFixed(3)} F${config.feedrateDrawMmMin}`
        );
      } else {
        lines.push(
          `G1 X${nextPt.x.toFixed(3)} Y${nextPt.y.toFixed(3)} F${config.feedrateDrawMmMin}`
        );
      }
      const dDraw = dist(currPt, nextPt);
      drawDistanceMm += dDraw;
      segments.push({
        type: 'G1',
        from: { ...currPt },
        to: { ...nextPt },
        lengthMm: dDraw,
        strokeIndex,
        toneDarkness: ptTone,
      });
      currPt = nextPt;
    }

    strokeIndex++;
  }

  lines.push('');
  if (config.penMode === 'z_axis') {
    lines.push(`G0 Z${config.zSafeTravelMm.toFixed(2)} F${config.feedrateZMmMin} ; Levanta caneta ao finalizar`);
    lines.push(`G0 X${originX.toFixed(3)} Y${originY.toFixed(3)} F${config.feedrateTravelMmMin} ; Retorna a origem`);
    if (config.presetId !== 'bambu_a1_z_pen') {
      lines.push('M84 ; Desliga motores (opcional)');
    }
  } else {
    lines.push(`${config.servoCmdUp} ; Levanta caneta ao finalizar`);
    lines.push(`G0 X0.000 Y0.000 F${config.feedrateTravelMmMin}`);
  }

  lines.push(
    `; Estatisticas: ${strokeIndex} tracos | Desenho=${drawDistanceMm.toFixed(1)}mm | Viagem=${travelDistanceMm.toFixed(1)}mm | Levantamentos=${penLifts}`
  );

  const gcode = lines.join('\n');

  // Dry Run G-code (Enquadramento sem riscar)
  const dryLines: string[] = [];
  dryLines.push('; ========================================================');
  dryLines.push(`; Dry Run (Enquadramento sem riscar) - ${dateTitle}`);
  dryLines.push(`; Area ocupada: ${wBox.toFixed(2)} x ${hBox.toFixed(2)} mm`);
  dryLines.push('; ========================================================');
  dryLines.push('G21');
  dryLines.push('G90');
  if (config.penMode === 'z_axis') {
    if (
      config.autoHomeBeforePlot &&
      (config.homeMode === 'BAMBU_A1_SAFE_QUICK' ||
        config.homeMode === 'BAMBU_A1_NATIVE_PLOTTER' ||
        config.homeMode === 'BAMBU_A1_FULL_RAW')
    ) {
      dryLines.push(...buildBambuA1StartSequence(config, minX, minY, wBox, hBox));
    } else {
      dryLines.push('M104 S0');
      dryLines.push('M140 S0');
      if (config.autoHomeBeforePlot && config.homeMode !== 'NONE') {
        dryLines.push(`G0 Z${config.zSafeTravelMm.toFixed(2)} F${config.feedrateZMmMin}`);
        dryLines.push(config.homeMode === 'G28_SAFE_Z' ? 'G28 X Y\nG28 Z' : 'G28 X Y');
      }
    }
    dryLines.push(`G0 Z${config.zPenUpMm.toFixed(2)} F${config.feedrateZMmMin} ; Caneta levantada o tempo todo`);
  } else {
    dryLines.push(`${config.servoCmdUp} ; Caneta levantada o tempo todo`);
  }
  dryLines.push(`G0 X${minX.toFixed(3)} Y${minY.toFixed(3)} F${config.feedrateTravelMmMin}`);
  dryLines.push('G4 P500');
  dryLines.push(`G0 X${maxX.toFixed(3)} Y${minY.toFixed(3)} F${config.feedrateDrawMmMin}`);
  dryLines.push('G4 P300');
  dryLines.push(`G0 X${maxX.toFixed(3)} Y${maxY.toFixed(3)} F${config.feedrateDrawMmMin}`);
  dryLines.push('G4 P300');
  dryLines.push(`G0 X${minX.toFixed(3)} Y${maxY.toFixed(3)} F${config.feedrateDrawMmMin}`);
  dryLines.push('G4 P300');
  dryLines.push(`G0 X${minX.toFixed(3)} Y${minY.toFixed(3)} F${config.feedrateDrawMmMin}`);
  if (config.penMode === 'z_axis') {
    dryLines.push(`G0 Z${config.zSafeTravelMm.toFixed(2)} F${config.feedrateZMmMin}`);
  } else {
    dryLines.push(config.servoCmdUp);
  }
  const dryRunGcode = dryLines.join('\n');

  // Build 1:1 SVG string
  let svg = '';
  if (activeStamps.length === 1) {
    // Single item 1:1 local SVG
    const single = activeStamps[0];
    const localGeom = getCachedItemLocalGeometry(fonts, single, config);
    const localSize = getItemLocalSizeMm(single);
    const svgW = (single.kind || 'stamp') === 'stamp' ? 29.8 : localSize.w;
    const svgH = (single.kind || 'stamp') === 'stamp' ? 15.6 : localSize.h;
    const localPaths: string[] = [];
    for (const poly of localGeom.polylines) {
      if (poly.points.length < 2) continue;
      const d = poly.points
        .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(3)} ${p.y.toFixed(3)}`)
        .join(' ');
      const strokeW = poly.kind === 'molecule' ? '0.35' : '0.20';
      localPaths.push(`    <path d="${d}" fill="none" stroke="#000000" stroke-width="${strokeW}" stroke-linecap="round" stroke-linejoin="round" />`);
    }
    svg = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      `<svg xmlns="http://www.w3.org/2000/svg" width="${svgW.toFixed(2)}mm" height="${svgH.toFixed(2)}mm" viewBox="0 0 ${svgW.toFixed(2)} ${svgH.toFixed(2)}">`,
      `  <g id="item_1to1_${single.id}">`,
      ...localPaths,
      '  </g>',
      '</svg>',
    ].join('\n');
  } else {
    svg = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      `<svg xmlns="http://www.w3.org/2000/svg" width="${config.bedWidthMm}mm" height="${config.bedHeightMm}mm" viewBox="0 0 ${config.bedWidthMm} ${config.bedHeightMm}">`,
      `  ${svgGroups.join('\n  ')}`,
      '</svg>',
    ].join('\n');
  }

  // Estimate time in seconds
  const drawTimeSec = (drawDistanceMm / Math.max(1, config.feedrateDrawMmMin)) * 60;
  const travelTimeSec = (travelDistanceMm / Math.max(1, config.feedrateTravelMmMin)) * 60;
  const zLiftTimeSec =
    config.penMode === 'z_axis'
      ? (penLifts * 2 * Math.abs(config.zPenUpMm - config.zPenDownMm) / Math.max(1, config.feedrateZMmMin)) * 60
      : (penLifts * 2 * config.dwellMs) / 1000;
  const estimatedTimeSec = drawTimeSec + travelTimeSec + zLiftTimeSec;

  // Verify safety: zero extrusion E and zero heating
  const nonCommentLines = lines.filter((l) => !l.trim().startsWith(';'));
  const hasExtrusionE = nonCommentLines.some((l) => /\bG[01]\b[^;]*\bE[-+]?\d/i.test(l));
  const hasHeating = nonCommentLines.some(
    (l) => /\bM109\b|\bM190\b|\bM104\s+S[1-9]|\bM140\s+S[1-9]/i.test(l)
  );

  return {
    gcode,
    dryRunGcode,
    svg,
    segments,
    stats: {
      totalLines: lines.length,
      totalStrokes: strokeIndex,
      drawDistanceMm,
      travelDistanceMm,
      penLifts,
      estimatedTimeSec,
      bboxPlotter: {
        minX,
        minY,
        maxX,
        maxY,
        width: wBox,
        height: hBox,
      },
      hasExtrusionE,
      hasHeating,
    },
  };
}

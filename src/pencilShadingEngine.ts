import { ImageItemConfig, Point2D, Polyline } from './types';

/**
 * Estimates paper background luminance from the border pixels of the image
 * and normalizes the grayscale grid so paper background becomes pure white (255),
 * preventing the plotter from hatching the gray background paper of a pencil drawing!
 */
export function removePaperBackgroundAndNormalize(
  gray: Float32Array,
  gridW: number,
  gridH: number,
  autoRemoveBackground = true
): Float32Array {
  if (!autoRemoveBackground) return gray;

  // Sample border ring (top, bottom, left, right margins)
  const borderSamples: number[] = [];
  const margin = Math.max(2, Math.floor(Math.min(gridW, gridH) * 0.05));

  for (let y = 0; y < gridH; y++) {
    for (let x = 0; x < gridW; x++) {
      if (
        x < margin ||
        x >= gridW - margin ||
        y < margin ||
        y >= gridH - margin
      ) {
        borderSamples.push(gray[y * gridW + x]);
      }
    }
  }

  borderSamples.sort((a, b) => a - b);
  // 65th percentile of border luminance represents the paper background tone
  const bgLum =
    borderSamples.length > 0
      ? borderSamples[Math.floor(borderSamples.length * 0.65)]
      : 235;
  const minLum =
    borderSamples.length > 0
      ? Math.min(20, borderSamples[0])
      : 15;

  // Stretch [minLum .. bgLum * 0.94] -> [0 .. 255] so paper background becomes pure white 255
  const whitePoint = Math.max(110, bgLum * 0.94);
  const blackPoint = Math.min(whitePoint - 40, minLum);
  const out = new Float32Array(gridW * gridH);

  for (let i = 0; i < gray.length; i++) {
    const v = gray[i];
    if (v >= whitePoint) {
      out[i] = 255;
    } else if (v <= blackPoint) {
      out[i] = 0;
    } else {
      const norm = (v - blackPoint) / (whitePoint - blackPoint);
      // Slight gamma curve (0.88) to enrich midtones in rose petals
      out[i] = Math.round(Math.pow(norm, 0.88) * 255);
    }
  }

  return out;
}

/**
 * Computes normalized darkness [0.0 .. 1.0] at any millimeter coordinate (xMm, yMm)
 * using bilinear interpolation on the grayscale grid.
 */
function sampleDarknessAtMm(
  gray: Float32Array,
  gridW: number,
  gridH: number,
  xMm: number,
  yMm: number,
  widthMm: number,
  heightMm: number,
  invert: boolean
): number {
  const gx = Math.max(
    0,
    Math.min(gridW - 1.001, (xMm / Math.max(1e-3, widthMm)) * (gridW - 1))
  );
  const gy = Math.max(
    0,
    Math.min(gridH - 1.001, (yMm / Math.max(1e-3, heightMm)) * (gridH - 1))
  );
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const tx = gx - x0;
  const ty = gy - y0;

  const v00 = gray[y0 * gridW + x0];
  const v10 = gray[y0 * gridW + (x0 + 1)];
  const v01 = gray[(y0 + 1) * gridW + x0];
  const v11 = gray[(y0 + 1) * gridW + (x0 + 1)];

  const vTop = v00 * (1 - tx) + v10 * tx;
  const vBot = v01 * (1 - tx) + v11 * tx;
  const lum = vTop * (1 - ty) + vBot * ty;

  const rawDark = invert ? lum / 255 : (255 - lum) / 255;
  return Math.max(0, Math.min(1, rawDark));
}

/**
 * Generates an angled directional hatching pass that only draws where image darkness >= minDarknessThreshold.
 * Each point carries `toneDarkness` (0..1) so both the 2D Simulator and G1 Z-axis pressure modulate the pencil weight!
 */
function buildAngledTonalHatchLayer(
  gray: Float32Array,
  gridW: number,
  gridH: number,
  widthMm: number,
  heightMm: number,
  angleDeg: number,
  spacingMm: number,
  minDarkness: number,
  layerBaseTone: number,
  invert: boolean
): Polyline[] {
  const rad = (angleDeg * Math.PI) / 180;
  const cosA = Math.cos(rad);
  const sinA = Math.sin(rad);

  const cx = widthMm * 0.5;
  const cy = heightMm * 0.5;
  const diag = Math.hypot(widthMm, heightMm);
  const halfDiag = diag * 0.52;

  const stepPerp = Math.max(0.22, spacingMm);
  const sampleStepAlong = Math.max(0.32, spacingMm * 0.75);
  const numLines = Math.ceil((halfDiag * 2) / stepPerp);

  const polylines: Polyline[] = [];

  for (let lineIdx = 0; lineIdx <= numLines; lineIdx++) {
    const v = -halfDiag + lineIdx * stepPerp;
    const numSamples = Math.ceil((halfDiag * 2) / sampleStepAlong);
    let currentPts: Point2D[] = [];
    let sumTone = 0;

    for (let s = 0; s <= numSamples; s++) {
      // Alternate scan direction (boustrophedon / zig-zag) to minimize air travel G0!
      const uProgress = lineIdx % 2 === 0 ? s / numSamples : 1 - s / numSamples;
      const u = -halfDiag + uProgress * (halfDiag * 2);

      // Rotate (u, v) back to local image coordinates (xMm, yMm)
      const xMm = cx + u * cosA - v * sinA;
      const yMm = cy + u * sinA + v * cosA;

      if (xMm < 0 || xMm > widthMm || yMm < 0 || yMm > heightMm) {
        if (currentPts.length >= 2) {
          polylines.push({
            points: currentPts,
            closed: false,
            kind: 'hatch',
            toneDarkness: Math.max(
              layerBaseTone,
              sumTone / currentPts.length
            ),
          });
        }
        currentPts = [];
        sumTone = 0;
        continue;
      }

      const darkness = sampleDarknessAtMm(
        gray,
        gridW,
        gridH,
        xMm,
        yMm,
        widthMm,
        heightMm,
        invert
      );

      if (darkness >= minDarkness) {
        currentPts.push({
          x: xMm,
          y: yMm,
          toneDarkness: darkness,
        });
        sumTone += darkness;
      } else {
        if (currentPts.length >= 2) {
          const segLen = Math.hypot(
            currentPts[currentPts.length - 1].x - currentPts[0].x,
            currentPts[currentPts.length - 1].y - currentPts[0].y
          );
          if (segLen >= Math.max(0.28, spacingMm * 0.7)) {
            polylines.push({
              points: currentPts,
              closed: false,
              kind: 'hatch',
              toneDarkness: Math.max(
                layerBaseTone,
                sumTone / currentPts.length
              ),
            });
          }
        }
        currentPts = [];
        sumTone = 0;
      }
    }

    if (currentPts.length >= 2) {
      polylines.push({
        points: currentPts,
        closed: false,
        kind: 'hatch',
        toneDarkness: Math.max(layerBaseTone, sumTone / currentPts.length),
      });
    }
  }

  return polylines;
}

/**
 * Generates realistic multi-layered graphite pencil sketch polylines (`pencil_realistic`)
 * tailored for reproducing shaded rose drawings, portraits, and botanical illustrations:
 * 1) Automatically strips paper background tone so only the flower/object is drawn
 * 2) Extracts expressive structural petal outlines & creases via Sobel gradient
 * 3) Builds up to 5 progressive cross-hatching layers at artistic pencil angles (28°, -32°, 72°, -78°, 5°)
 *    with progressively finer spacing in deep shadows!
 */
export function buildRealisticPencilSketchPolylines(
  rawGray: Float32Array,
  gridW: number,
  gridH: number,
  widthMm: number,
  heightMm: number,
  imgCfg: ImageItemConfig,
  extractEdgeContoursFn: (
    edgeGrid: Float32Array,
    edgeThresh: number
  ) => Polyline[]
): Polyline[] {
  const normGray = removePaperBackgroundAndNormalize(
    rawGray,
    gridW,
    gridH,
    imgCfg.autoRemoveBackground ?? true
  );

  const polylines: Polyline[] = [];

  // 1. Structural Petal Outlines & Creases (Sobel Gradient)
  const edgeField = new Float32Array(gridW * gridH);
  edgeField.fill(255);
  for (let y = 1; y < gridH - 1; y++) {
    for (let x = 1; x < gridW - 1; x++) {
      const tl = normGray[(y - 1) * gridW + (x - 1)];
      const tc = normGray[(y - 1) * gridW + x];
      const tr = normGray[(y - 1) * gridW + (x + 1)];
      const ml = normGray[y * gridW + (x - 1)];
      const mr = normGray[y * gridW + (x + 1)];
      const bl = normGray[(y + 1) * gridW + (x - 1)];
      const bc = normGray[(y + 1) * gridW + x];
      const br = normGray[(y + 1) * gridW + (x + 1)];

      const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
      const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
      const mag = Math.min(255, Math.hypot(gx, gy) * 0.42);
      edgeField[y * gridW + x] = 255 - mag;
    }
  }

  const sensitivity = imgCfg.edgeSensitivity ?? 46;
  const edgePolys = extractEdgeContoursFn(edgeField, 255 - sensitivity).map(
    (p) => ({
      ...p,
      toneDarkness: 0.92,
      points: p.points.map((pt) => ({ ...pt, toneDarkness: 0.92 })),
    })
  );
  polylines.push(...edgePolys);

  // 2. Multi-Layer Tonal Graphite Shading (6 progressive artistic pencil layers preserving bright petal highlights!)
  const bias = (145 - (imgCfg.threshold || 145)) / 300;
  const baseSpacing = Math.max(0.24, (imgCfg.lineSpacingMm || 0.65) * 0.85);
  const numLayers = Math.max(2, Math.min(5, imgCfg.shadingLayersCount ?? 4));

  const layerSpecs = [
    // Layer 1: Softest mid-light petal veil (keeps bright highlights white!)
    {
      angle: 32,
      spacing: baseSpacing * 1.55,
      minDark: Math.max(0.14, 0.22 + bias),
      tone: 0.26,
    },
    // Layer 2: Sculpted petal volume (-30° gentle cross-hatch)
    {
      angle: -30,
      spacing: baseSpacing * 1.22,
      minDark: Math.max(0.26, 0.36 + bias),
      tone: 0.46,
    },
    // Layer 3: Inner petal folds & leaf depth (68° pass)
    {
      angle: 68,
      spacing: baseSpacing * 0.96,
      minDark: Math.max(0.40, 0.50 + bias),
      tone: 0.68,
    },
    // Layer 4: Deep shadows beneath petals (-65° dense pass)
    {
      angle: -65,
      spacing: baseSpacing * 0.78,
      minDark: Math.max(0.56, 0.64 + bias),
      tone: 0.86,
    },
    // Layer 5: Darkest rose core & crevices (12° + 90° graphite velvet pass)
    {
      angle: 12,
      spacing: baseSpacing * 0.62,
      minDark: Math.max(0.70, 0.78 + bias),
      tone: 1.0,
    },
  ];

  for (let i = 0; i < numLayers; i++) {
    const spec = layerSpecs[i];
    const layerLines = buildAngledTonalHatchLayer(
      normGray,
      gridW,
      gridH,
      widthMm,
      heightMm,
      spec.angle,
      spec.spacing,
      spec.minDark,
      spec.tone,
      imgCfg.invert
    );
    polylines.push(...layerLines);
  }

  return polylines;
}

/**
 * Generates Contour-Flow Shading (`contour_flow_shading`) where pencil strokes
 * curve naturally along the rose petals' gradient tangent vectors!
 */
export function buildContourFlowShadingPolylines(
  rawGray: Float32Array,
  gridW: number,
  gridH: number,
  widthMm: number,
  heightMm: number,
  imgCfg: ImageItemConfig,
  extractEdgeContoursFn: (
    edgeGrid: Float32Array,
    edgeThresh: number
  ) => Polyline[]
): Polyline[] {
  const normGray = removePaperBackgroundAndNormalize(
    rawGray,
    gridW,
    gridH,
    imgCfg.autoRemoveBackground ?? true
  );

  // Compute smoothed gradient tangent field (direction along isophotes / petal curves)
  const tanX = new Float32Array(gridW * gridH);
  const tanY = new Float32Array(gridW * gridH);
  const edgeField = new Float32Array(gridW * gridH);
  edgeField.fill(255);

  for (let y = 1; y < gridH - 1; y++) {
    for (let x = 1; x < gridW - 1; x++) {
      const idx = y * gridW + x;
      const gx =
        normGray[y * gridW + (x + 1)] - normGray[y * gridW + (x - 1)];
      const gy =
        normGray[(y + 1) * gridW + x] - normGray[(y - 1) * gridW + x];
      const mag = Math.hypot(gx, gy);
      edgeField[idx] = Math.max(0, 255 - mag * 0.9);
      if (mag > 1.5) {
        // Tangent is perpendicular to brightness gradient: (-gy, gx)
        tanX[idx] = -gy / mag;
        tanY[idx] = gx / mag;
      } else {
        // Default gentle curve when flat
        tanX[idx] = 0.866;
        tanY[idx] = -0.5;
      }
    }
  }

  const polylines: Polyline[] = [];

  // 1. Structural outlines
  const edgePolys = extractEdgeContoursFn(
    edgeField,
    255 - (imgCfg.edgeSensitivity ?? 46)
  ).map((p) => ({
    ...p,
    toneDarkness: 0.9,
    points: p.points.map((pt) => ({ ...pt, toneDarkness: 0.9 })),
  }));
  polylines.push(...edgePolys);

  // 2. Seed streamlines across the image; denser seeds in darker regions
  const baseSpacing = Math.max(0.32, imgCfg.lineSpacingMm || 0.65);
  const stepSeed = baseSpacing * 0.95;
  const bias = (145 - (imgCfg.threshold || 145)) / 300;

  for (let y0 = stepSeed * 0.5; y0 < heightMm; y0 += stepSeed) {
    for (let x0 = stepSeed * 0.5; x0 < widthMm; x0 += stepSeed) {
      const d0 = sampleDarknessAtMm(
        normGray,
        gridW,
        gridH,
        x0,
        y0,
        widthMm,
        heightMm,
        imgCfg.invert
      );
      if (d0 < Math.max(0.12, 0.20 + bias)) continue;

      // Determine whether this seed fires based on local darkness density
      const cellHash =
        Math.abs(Math.sin(x0 * 12.9898 + y0 * 78.233) * 43758.5453) % 1;
      if (d0 < 0.38 && cellHash > 0.42) continue;
      if (d0 < 0.62 && cellHash > 0.75) continue;

      // Trace short curved pencil stroke along the petal flow field
      const strokePts: Point2D[] = [{ x: x0, y: y0, toneDarkness: d0 }];
      let currX = x0;
      let currY = y0;
      let prevDx = 0;
      let prevDy = 0;
      const maxSteps = Math.round(4 + d0 * 10);
      const dtMm = baseSpacing * 0.55;

      for (let st = 0; st < maxSteps; st++) {
        const gx = Math.min(
          gridW - 2,
          Math.max(1, Math.round((currX / widthMm) * (gridW - 1)))
        );
        const gy = Math.min(
          gridH - 2,
          Math.max(1, Math.round((currY / heightMm) * (gridH - 1)))
        );
        let dx = tanX[gy * gridW + gx];
        let dy = tanY[gy * gridW + gx];

        // Keep consistent forward direction
        if (st > 0 && dx * prevDx + dy * prevDy < 0) {
          dx = -dx;
          dy = -dy;
        }
        prevDx = dx;
        prevDy = dy;

        currX += dx * dtMm;
        currY += dy * dtMm;
        if (currX < 0.5 || currX > widthMm - 0.5 || currY < 0.5 || currY > heightMm - 0.5) {
          break;
        }

        const dCurr = sampleDarknessAtMm(
          normGray,
          gridW,
          gridH,
          currX,
          currY,
          widthMm,
          heightMm,
          imgCfg.invert
        );
        if (dCurr < 0.12) break;
        strokePts.push({ x: currX, y: currY, toneDarkness: dCurr });
      }

      if (strokePts.length >= 2) {
        polylines.push({
          points: strokePts,
          closed: false,
          kind: 'hatch',
          toneDarkness: d0,
        });
      }
    }
  }

  return polylines;
}

/**
 * Generates 100% Continuous Single-Line Organic Pencil Scribble Shading (`organic_scribble`)
 * WITHOUT lifting the pen at edges or between rows!
 * Key artistic improvements:
 * 1) Never lifts the pen at the borders: curves smoothly into the next row inside the active object's bounding span!
 * 2) In light/highlight areas between petals, collapses the loop amplitude to a delicate micro-line with lightest Z-pressure (`toneDarkness = 0.08`) instead of lifting.
 * 3) Uses 35°-tilted hand-angled elliptical graphite loops whose density, frequency, and Z-pressure respond smoothly to local shadow darkness!
 * 4) Preserves clean outer margins so the pen only traverses the actual drawing area (rose/portrait/object), never wasting time on blank white paper corners.
 */
export function buildOrganicScribbleShadingPolylines(
  rawGray: Float32Array,
  gridW: number,
  gridH: number,
  widthMm: number,
  heightMm: number,
  imgCfg: ImageItemConfig,
  _extractEdgeContoursFn: (
    edgeGrid: Float32Array,
    edgeThresh: number
  ) => Polyline[]
): Polyline[] {
  const normGray = removePaperBackgroundAndNormalize(
    rawGray,
    gridW,
    gridH,
    imgCfg.autoRemoveBackground ?? true
  );

  const baseSpacing = Math.max(0.42, (imgCfg.lineSpacingMm || 0.65) * 1.45);
  const numRows = Math.max(10, Math.floor(heightMm / baseSpacing));
  const bias = (145 - (imgCfg.threshold || 145)) / 300;
  const minDark = Math.max(0.09, 0.16 + bias);

  // Pre-scan each row to find the exact active horizontal span [xStart, xEnd] where the drawing exists
  // so the continuous pen hugs the object's silhouette at the borders instead of going to empty paper edges!
  const rowSpans: Array<{ r: number; yCenter: number; xMin: number; xMax: number }> = [];
  const scanCols = Math.max(60, Math.round(widthMm * 2.5));

  for (let r = 0; r < numRows; r++) {
    const yCenter = (r + 0.5) * baseSpacing;
    if (yCenter >= heightMm) break;

    let xMin = Infinity;
    let xMax = -Infinity;
    for (let c = 0; c <= scanCols; c++) {
      const x = (c / scanCols) * widthMm;
      const d = sampleDarknessAtMm(
        normGray,
        gridW,
        gridH,
        x,
        yCenter,
        widthMm,
        heightMm,
        imgCfg.invert
      );
      if (d >= minDark) {
        if (x < xMin) xMin = x;
        if (x > xMax) xMax = x;
      }
    }
    if (isFinite(xMin) && xMax > xMin + 0.5) {
      rowSpans.push({ r, yCenter, xMin, xMax });
    }
  }

  if (rowSpans.length === 0) return [];

  // Build ONE SINGLE CONTINUOUS POLYLINE from top to bottom without EVER lifting the pen!
  const continuousPts: Point2D[] = [];
  const handTiltRad = (35 * Math.PI) / 180;
  const cosTilt = Math.cos(handTiltRad);
  const sinTilt = Math.sin(handTiltRad);
  let phase = 0;
  let lastPt: Point2D | null = null;

  for (let idx = 0; idx < rowSpans.length; idx++) {
    const row = rowSpans[idx];
    const goingRight = idx % 2 === 0;
    const xStart = goingRight ? row.xMin : row.xMax;
    const xEnd = goingRight ? row.xMax : row.xMin;
    const spanLen = Math.max(0.5, Math.abs(xEnd - xStart));

    // Smooth curved turnaround from previous row's end to this row's start WITHOUT lifting the pen!
    if (lastPt) {
      const turnSteps = 6;
      const midX = (lastPt.x + xStart) * 0.5;
      const midY = (lastPt.y + row.yCenter) * 0.5;
      // Gentle outward arc at the border
      const arcOut = (goingRight ? -1 : 1) * Math.min(1.2, baseSpacing * 0.45);
      for (let tIdx = 1; tIdx <= turnSteps; tIdx++) {
        const t = tIdx / turnSteps;
        const u = 1 - t;
        const tx =
          u * u * lastPt.x + 2 * u * t * (midX + arcOut) + t * t * xStart;
        const ty = u * u * lastPt.y + 2 * u * t * midY + t * t * row.yCenter;
        const td = sampleDarknessAtMm(
          normGray,
          gridW,
          gridH,
          tx,
          ty,
          widthMm,
          heightMm,
          imgCfg.invert
        );
        continuousPts.push({
          x: Math.max(0, Math.min(widthMm, tx)),
          y: Math.max(0, Math.min(heightMm, ty)),
          toneDarkness: Math.max(0.08, td),
        });
      }
    }

    const totalSamples = Math.max(12, Math.round(spanLen * 11));
    for (let s = 0; s <= totalSamples; s++) {
      const u = s / totalSamples;
      const xBase = xStart + (xEnd - xStart) * u;
      const darkness = sampleDarknessAtMm(
        normGray,
        gridW,
        gridH,
        xBase,
        row.yCenter,
        widthMm,
        heightMm,
        imgCfg.invert
      );

      if (darkness < minDark) {
        // Light/highlight bridge inside the drawing: keep pen down with ultra-light Z pressure (0.08) and minimal straight glide
        phase += 0.15;
        const pt: Point2D = {
          x: Math.max(0, Math.min(widthMm, xBase)),
          y: Math.max(
            0,
            Math.min(heightMm, row.yCenter + Math.sin(phase) * 0.04)
          ),
          toneDarkness: 0.08,
        };
        continuousPts.push(pt);
        lastPt = pt;
        continue;
      }

      // Rich organic shading: hand-tilted elliptical graphite loops whose density & size scale with shadow depth
      const effDark = Math.pow(
        Math.min(1, (darkness - minDark) / Math.max(0.15, 1 - minDark)),
        0.85
      );
      phase += 0.42 + effDark * 1.48;
      const localRx = baseSpacing * (0.16 + effDark * 0.48);
      const localRy = baseSpacing * (0.22 + effDark * 0.62);
      const ex = Math.cos(phase) * localRx;
      const ey = Math.sin(phase * 1.07) * localRy;

      // Rotate loop by 35° to mimic natural human hand pencil angle
      const rx = ex * cosTilt - ey * sinTilt;
      const ry = ex * sinTilt + ey * cosTilt;

      const px = Math.max(0, Math.min(widthMm, xBase + rx));
      const py = Math.max(0, Math.min(heightMm, row.yCenter + ry));

      const pt: Point2D = {
        x: px,
        y: py,
        toneDarkness: Math.max(0.18, darkness),
      };
      continuousPts.push(pt);
      lastPt = pt;
    }
  }

  if (continuousPts.length < 2) return [];

  return [
    {
      points: continuousPts,
      closed: false,
      kind: 'contour',
      toneDarkness: 0.72,
    },
  ];
}

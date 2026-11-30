import { Font } from 'opentype.js';
import {
  HandwritingConfig,
  HandwritingFontStyle,
  Point2D,
  Polyline,
} from './types';
import {
  applyGlyphThinning,
  generateContinuousContourSpiralForGlyph,
} from './contourSpiralEngine';
import {
  resolveSingleLineGlyph,
  sampleSmoothSpline,
} from './singleLineCursiveFont';
import { commandsToContours, generateScanlineHatch } from './vectorEngine';

export interface HandwritingFonts {
  cursiveFont: Font;
  handFont: Font;
  cleanFont: Font;
  boldFont: Font;
}

export const HANDWRITING_TEXT_PRESETS: Array<{
  label: string;
  text: string;
  style: HandwritingFontStyle;
  perfectionPct: number;
}> = [
  {
    label: 'hello (Estilo Apple Cursivo)',
    text: 'hello',
    style: 'cursive_connected_hello',
    perfectionPct: 96,
  },
  {
    label: 'Coração & Educação (Acentos + ç)',
    text: 'Educação com coração!\nParabéns pela dedicação,\nvocê avançou muito!',
    style: 'cursive_connected_hello',
    perfectionPct: 82,
  },
  {
    label: 'Bilhete Humano Irregular',
    text: 'Atenção na revisão:\nNão esqueça as equações\ne faça com capricho!',
    style: 'human_casual_hand',
    perfectionPct: 58,
  },
  {
    label: 'Assinatura Profª Maisa',
    text: 'Visto com carinho,\nProfª Maisa — Ciências & Química',
    style: 'cursive_connected_hello',
    perfectionPct: 88,
  },
];

/**
 * Deterministic pseudo-random generator (Mulberry32) so human anomalies/vibrations stay stable unless seed changes
 */
function makeRng(seed: number): () => number {
  let a = (seed | 0) + 0x6d2b79f5;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Applies organic human hand tremor, micro-vibrations, and natural pen anomalies along a polyline
 */
function applyHumanVibrationToPoint(
  pt: Point2D,
  charIndex: number,
  pointIndex: number,
  cfg: HandwritingConfig
): Point2D {
  const imperfection = Math.max(
    0,
    Math.min(1, (100 - (cfg.humanPerfectionPct ?? 85)) / 100)
  );
  const tremorAmp =
    (cfg.tremorAmplitudeMm ?? 0.12) * (0.25 + imperfection * 1.35);
  if (tremorAmp <= 0.002 && imperfection <= 0.01) return pt;

  const freq = Math.max(0.2, cfg.tremorFrequency ?? 1.8);
  const seedPhase = (cfg.randomSeed || 42) * 0.73 + charIndex * 2.17;

  // Multi-harmonic physiological hand tremor (low frequency drift + high frequency micro-vibration)
  const dx =
    tremorAmp *
    (0.62 * Math.sin(pt.x * freq * 1.7 + pt.y * freq * 1.1 + seedPhase) +
      0.38 * Math.cos(pointIndex * 0.65 + seedPhase * 1.9));
  const dy =
    tremorAmp *
    (0.62 * Math.cos(pt.x * freq * 1.3 - pt.y * freq * 1.9 + seedPhase * 1.3) +
      0.38 * Math.sin(pointIndex * 0.55 + seedPhase * 2.3));

  return {
    x: pt.x + dx,
    y: pt.y + dy,
  };
}

/**
 * Generates decorative frame around the handwritten note
 */
function buildFramePolylines(
  widthMm: number,
  heightMm: number,
  frameStyle: HandwritingConfig['frameStyle']
): Polyline[] {
  if (!frameStyle || frameStyle === 'none') return [];
  const polys: Polyline[] = [];
  const m = 1.2;
  const w = Math.max(10, widthMm - m * 2);
  const h = Math.max(8, heightMm - m * 2);

  const makeRoundedRect = (
    x0: number,
    y0: number,
    rw: number,
    rh: number,
    r: number
  ): Polyline => {
    const pts: Point2D[] = [];
    const cr = Math.min(r, rw * 0.25, rh * 0.25);
    const corners = [
      { cx: x0 + rw - cr, cy: y0 + cr, a0: -Math.PI / 2, a1: 0 },
      { cx: x0 + rw - cr, cy: y0 + rh - cr, a0: 0, a1: Math.PI / 2 },
      { cx: x0 + cr, cy: y0 + rh - cr, a0: Math.PI / 2, a1: Math.PI },
      { cx: x0 + cr, cy: y0 + cr, a0: Math.PI, a1: Math.PI * 1.5 },
    ];
    for (const c of corners) {
      for (let i = 0; i <= 8; i++) {
        const a = c.a0 + ((c.a1 - c.a0) * i) / 8;
        pts.push({
          x: c.cx + Math.cos(a) * cr,
          y: c.cy + Math.sin(a) * cr,
        });
      }
    }
    pts.push({ ...pts[0] });
    return { points: pts, closed: true, kind: 'contour' };
  };

  if (frameStyle === 'rounded_box') {
    polys.push(makeRoundedRect(m, m, w, h, 3.5));
  } else if (frameStyle === 'double_badge') {
    polys.push(makeRoundedRect(m, m, w, h, 4.0));
    polys.push(makeRoundedRect(m + 1.4, m + 1.4, w - 2.8, h - 2.8, 2.8));
  } else if (frameStyle === 'ornate_corners') {
    polys.push(makeRoundedRect(m, m, w, h, 2.0));
    const cLen = Math.min(7, w * 0.15, h * 0.15);
    const inset = m + 1.8;
    // 4 corner L-brackets
    polys.push({
      points: [
        { x: inset, y: inset + cLen },
        { x: inset, y: inset },
        { x: inset + cLen, y: inset },
      ],
      closed: false,
      kind: 'contour',
    });
    polys.push({
      points: [
        { x: widthMm - inset - cLen, y: inset },
        { x: widthMm - inset, y: inset },
        { x: widthMm - inset, y: inset + cLen },
      ],
      closed: false,
      kind: 'contour',
    });
    polys.push({
      points: [
        { x: inset, y: heightMm - inset - cLen },
        { x: inset, y: heightMm - inset },
        { x: inset + cLen, y: heightMm - inset },
      ],
      closed: false,
      kind: 'contour',
    });
    polys.push({
      points: [
        { x: widthMm - inset - cLen, y: heightMm - inset },
        { x: widthMm - inset, y: heightMm - inset },
        { x: widthMm - inset, y: heightMm - inset - cLen },
      ],
      closed: false,
      kind: 'contour',
    });
  }

  return polys;
}

/**
 * Builds realistic human handwriting or connected cursive ("hello" Apple style) polylines
 * with full Portuguese diacritics (á, é, í, ó, ú, ã, õ, â, ê, ô, ç, etc.),
 * letter-by-letter human variations, and continuous cursive connecting strokes!
 */
export function buildHandwritingLocalPolylines(
  fonts: HandwritingFonts,
  cfg: HandwritingConfig
): {
  polylines: Polyline[];
  computedWidthMm: number;
  computedHeightMm: number;
} {
  const rawText = (cfg.text || 'hello').replace(/\r\n/g, '\n');
  const lines = rawText.split('\n');
  const rng = makeRng(cfg.randomSeed || 101);
  const fontSizeMm = Math.max(2.5, Math.min(85, cfg.fontSizeMm || 10));
  const imperfection = Math.max(
    0,
    Math.min(1, (100 - (cfg.humanPerfectionPct ?? 88)) / 100)
  );
  const slantRad =
    ((cfg.slantDeg + (cfg.fontStyle === 'school_script' ? 9 : 0)) * Math.PI) /
    180;
  const tanSlant = Math.tan(slantRad);
  const lineGapMm = fontSizeMm * Math.max(1.0, cfg.lineSpacingMult || 1.45);
  const padX = 3.5;
  const padY = 4.0;

  // =========================================================================
  // TRUE SINGLE-LINE CONTINUOUS CURSIVE ENGINE (NO PEN LIFT PER WORD!)
  // Active when fontStyle === 'school_script' or 'cursive_connected_hello' with single_stroke
  // =========================================================================
  if (
    cfg.fontStyle === 'school_script' ||
    (cfg.fontStyle === 'cursive_connected_hello' &&
      cfg.fillStyle === 'single_stroke')
  ) {
    const singlePolys: Polyline[] = [];
    let gMaxX = 20;
    let gMaxY = 12;
    let charCount = 0;

    for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
      const lineText = lines[lineIdx];
      const baselineYMm = padY + fontSizeMm + lineIdx * lineGapMm;

      if (!lineText.trim()) {
        gMaxY = Math.max(gMaxY, baselineYMm + fontSizeMm * 0.4);
        continue;
      }

      let cursorX = padX;
      let activeWordStroke: Point2D[] = [];
      let prevConnectedRight = false;
      const pendingMarks: Polyline[] = [];

      const flushWord = () => {
        if (activeWordStroke.length >= 2) {
          singlePolys.push({
            points: activeWordStroke,
            closed: false,
            kind: 'contour',
          });
        }
        activeWordStroke = [];
        prevConnectedRight = false;
        // Draw dots on i/j, cross on t, accents and cedilla right after finishing the continuous word!
        if (pendingMarks.length > 0) {
          singlePolys.push(...pendingMarks);
          pendingMarks.length = 0;
        }
      };

      for (let i = 0; i < lineText.length; i++) {
        const ch = lineText[i];
        charCount++;

        if (ch === ' ') {
          flushWord();
          cursorX +=
            fontSizeMm * 0.45 * (1 + (rng() - 0.5) * 0.25 * imperfection);
          continue;
        }

        const resolved = resolveSingleLineGlyph(ch);
        if (!resolved) {
          flushWord();
          cursorX += fontSizeMm * 0.35;
          continue;
        }

        const { glyph, extraDiacritics } = resolved;
        const waveY =
          (cfg.baselineWaveMm ?? 0.35) *
          imperfection *
          (Math.sin(i * 0.75 + lineIdx * 1.9) + (rng() - 0.5) * 0.8);
        const scaleJit =
          1 +
          ((cfg.sizeJitterPct ?? 8) / 100) *
            imperfection *
            ((rng() - 0.5) * 1.8);
        const angJitRad =
          (((cfg.angleJitterDeg ?? 4.5) *
            imperfection *
            ((rng() - 0.5) * 1.8)) *
            Math.PI) /
          180;
        const cosA = Math.cos(angJitRad);
        const sinA = Math.sin(angJitRad);

        const mapLocalPt = (
          lx: number,
          ly: number,
          ptIdx: number
        ): Point2D => {
          const sx = lx * fontSizeMm * scaleJit;
          const sy = ly * fontSizeMm * scaleJit;
          const slX = sx - sy * tanSlant;
          const slY = sy;
          const rx = slX * cosA - slY * sinA;
          const ry = slX * sinA + slY * cosA;
          const worldPt = applyHumanVibrationToPoint(
            { x: cursorX + rx, y: baselineYMm + waveY + ry },
            charCount,
            ptIdx,
            cfg
          );
          if (worldPt.x + padX > gMaxX) gMaxX = worldPt.x + padX;
          if (worldPt.y + padY > gMaxY) gMaxY = worldPt.y + padY;
          return worldPt;
        };

        const canChainToPrev =
          cfg.connectCursiveLetters &&
          prevConnectedRight &&
          glyph.connectsLeft &&
          glyph.strokes.length === 1;

        if (!canChainToPrev) {
          flushWord();
        }

        for (let sIdx = 0; sIdx < glyph.strokes.length; sIdx++) {
          const rawStroke = glyph.strokes[sIdx];
          const sampled = sampleSmoothSpline(rawStroke, 5);
          const mappedPts = sampled.map((p, idx) =>
            mapLocalPt(p.x, p.y, idx + sIdx * 20)
          );

          if (sIdx === 0 && canChainToPrev && activeWordStroke.length > 0) {
            // Smoothly join directly onto the ongoing single-stroke word WITHOUT lifting the pen!
            activeWordStroke.push(...mappedPts);
          } else {
            if (activeWordStroke.length >= 2) {
              singlePolys.push({
                points: activeWordStroke,
                closed: false,
                kind: 'contour',
              });
            }
            activeWordStroke = mappedPts;
          }
        }

        prevConnectedRight = Boolean(glyph.connectsRight);

        // Queue secondary marks (i/j dot, t bar, Portuguese accents & cedilla)
        const allMarks = [...(glyph.accents || []), ...extraDiacritics];
        for (const mStroke of allMarks) {
          const sampledMark = sampleSmoothSpline(mStroke, 4);
          const mappedMark = sampledMark.map((p, idx) =>
            mapLocalPt(p.x, p.y, idx + 80)
          );
          if (mappedMark.length >= 2) {
            pendingMarks.push({
              points: mappedMark,
              closed: false,
              kind: 'contour',
            });
          }
        }

        const advanceMm =
          glyph.w * fontSizeMm * scaleJit +
          (cfg.connectCursiveLetters && glyph.connectsRight
            ? cfg.letterSpacingMm * 0.4
            : cfg.letterSpacingMm + fontSizeMm * 0.06);
        cursorX += Math.max(fontSizeMm * 0.18, advanceMm);
      }

      flushWord();

      if (cfg.notebookRuledLines) {
        const ruleY = baselineYMm + fontSizeMm * 0.16;
        singlePolys.push({
          points: [
            { x: padX * 0.6, y: ruleY },
            { x: Math.max(gMaxX, cursorX + padX * 0.5), y: ruleY },
          ],
          closed: false,
          kind: 'hatch',
        });
      }
    }

    if (cfg.underlineFlourish) {
      const flourishY = gMaxY + fontSizeMm * 0.18;
      const wSpan = Math.max(18, gMaxX - padX * 2);
      const fPts: Point2D[] = [];
      for (let i = 0; i <= 48; i++) {
        const t = i / 48;
        const x = padX + t * wSpan;
        const arch =
          -Math.sin(t * Math.PI) * (fontSizeMm * 0.22) +
          Math.sin(t * Math.PI * 3) * (fontSizeMm * 0.06);
        fPts.push(
          applyHumanVibrationToPoint({ x, y: flourishY + arch }, 999, i, cfg)
        );
      }
      singlePolys.push({ points: fPts, closed: false, kind: 'contour' });
      gMaxY = flourishY + fontSizeMm * 0.35;
    }

    const finalW = Number(Math.max(20, gMaxX + padX).toFixed(1));
    const finalH = Number(Math.max(12, gMaxY + padY * 0.5).toFixed(1));
    singlePolys.push(...buildFramePolylines(finalW, finalH, cfg.frameStyle));

    return {
      polylines: singlePolys,
      computedWidthMm: finalW,
      computedHeightMm: finalH,
    };
  }

  // Choose OpenType font for filled/outline styles
  let font = fonts.cursiveFont;
  if (cfg.fontStyle === 'human_casual_hand') {
    font = fonts.handFont;
  } else if (cfg.fontStyle === 'architect_clean') {
    font = fonts.cleanFont;
  } else if (cfg.fontStyle === 'calligraphy_bold') {
    font = fonts.boldFont;
  }

  const refCap = font.tables.os2?.sCapHeight || font.ascender || 1400;
  const unitScale = fontSizeMm / Math.max(100, refCap);
  const tolUnits = Math.max(1.5, 0.035 / unitScale);

  // In connected cursive mode, tighten tracking slightly so adjacent lowercase letters naturally touch and join!
  const isCursiveStyle = cfg.fontStyle === 'cursive_connected_hello';
  const effectiveTrackingMm =
    cfg.letterSpacingMm +
    (isCursiveStyle && cfg.connectCursiveLetters ? -fontSizeMm * 0.045 : 0);

  const polylines: Polyline[] = [];

  let globalMaxX = 20;
  let globalMaxY = 12;
  let charGlobalCounter = 0;

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const lineText = lines[lineIdx];
    const baselineYMm = padY + fontSizeMm + lineIdx * lineGapMm;

    if (!lineText.trim()) {
      globalMaxY = Math.max(globalMaxY, baselineYMm + fontSizeMm * 0.4);
      continue;
    }

    let cursorXMm = padX;
    const glyphs = font.stringToGlyphs(lineText);
    let prevGlyphExitPt: Point2D | null = null;

    for (let i = 0; i < glyphs.length; i++) {
      const ch = lineText[i] || '';
      const glyph = glyphs[i];
      charGlobalCounter++;

      if (ch === ' ') {
        const spaceAdvMm =
          ((glyph.advanceWidth || font.unitsPerEm * 0.3) * unitScale +
            effectiveTrackingMm) *
          (1 + (rng() - 0.5) * 0.25 * imperfection);
        cursorXMm += Math.max(fontSizeMm * 0.22, spaceAdvMm);
        prevGlyphExitPt = null;
        continue;
      }

      if (i > 0) {
        const kern = font.getKerningValue(glyphs[i - 1], glyph);
        cursorXMm += kern * unitScale;
      }

      // Per-letter human anomalies: baseline wave, size jitter, angle jitter
      const waveY =
        (cfg.baselineWaveMm ?? 0.35) *
        imperfection *
        (Math.sin(i * 0.75 + lineIdx * 1.9) + (rng() - 0.5) * 0.9);
      const scaleJitter =
        1 +
        ((cfg.sizeJitterPct ?? 8) / 100) *
          imperfection *
          ((rng() - 0.5) * 2.0);
      const angleJitterRad =
        (((cfg.angleJitterDeg ?? 4.5) *
          imperfection *
          ((rng() - 0.5) * 2.0)) *
          Math.PI) /
        180;
      const cosA = Math.cos(angleJitterRad);
      const sinA = Math.sin(angleJitterRad);

      const rawPath = glyph.getPath(0, 0, font.unitsPerEm);
      const glyphOriginX = cursorXMm;
      const glyphOriginY = baselineYMm + waveY;

      let ptCounter = 0;
      const rawContours = commandsToContours(
        rawPath.commands,
        tolUnits,
        (pt) => {
          ptCounter++;
          // opentype getPath(0,0) has Y=0 on baseline, negative Y above baseline
          const localX = pt.x * unitScale * scaleJitter;
          const localY = pt.y * unitScale * scaleJitter;
          // Apply slant (italic tilt)
          const slantedX = localX - localY * tanSlant;
          const slantedY = localY;
          // Apply per-character rotation jitter around baseline
          const rotX = slantedX * cosA - slantedY * sinA;
          const rotY = slantedX * sinA + slantedY * cosA;

          const worldPt: Point2D = {
            x: glyphOriginX + rotX,
            y: glyphOriginY + rotY,
          };
          return applyHumanVibrationToPoint(
            worldPt,
            charGlobalCounter,
            ptCounter,
            cfg
          );
        }
      );

      if (rawContours.length > 0) {
        // Compute glyph bbox for cursive ligature connection and total size
        let gMinX = Infinity,
          gMinY = Infinity,
          gMaxX = -Infinity,
          gMaxY = -Infinity;
        for (const c of rawContours) {
          for (const p of c) {
            if (p.x < gMinX) gMinX = p.x;
            if (p.y < gMinY) gMinY = p.y;
            if (p.x > gMaxX) gMaxX = p.x;
            if (p.y > gMaxY) gMaxY = p.y;
          }
        }
        globalMaxX = Math.max(globalMaxX, gMaxX + padX);
        globalMaxY = Math.max(globalMaxY, gMaxY + padY);

        // If connected cursive is active ("hello" Apple style), draw a smooth cursive ligature curve from the previous letter's exit tail to this letter's entry!
        const isConnectableChar = /[a-záéíóúãõâêôàüç]/i.test(ch);
        if (
          cfg.connectCursiveLetters &&
          prevGlyphExitPt &&
          isConnectableChar &&
          gMinX - prevGlyphExitPt.x < fontSizeMm * 0.65 &&
          gMinX >= prevGlyphExitPt.x - fontSizeMm * 0.25
        ) {
          const entryPt: Point2D = {
            x: gMinX + Math.min(0.4, (gMaxX - gMinX) * 0.15),
            y: glyphOriginY - fontSizeMm * 0.24,
          };
          const midX = (prevGlyphExitPt.x + entryPt.x) * 0.5;
          const dipY =
            Math.max(prevGlyphExitPt.y, entryPt.y) + fontSizeMm * 0.08;
          const ligPts: Point2D[] = [];
          const steps = 8;
          for (let s = 0; s <= steps; s++) {
            const t = s / steps;
            const u = 1 - t;
            const bx =
              u * u * prevGlyphExitPt.x +
              2 * u * t * midX +
              t * t * entryPt.x;
            const by =
              u * u * prevGlyphExitPt.y +
              2 * u * t * dipY +
              t * t * entryPt.y;
            ligPts.push(
              applyHumanVibrationToPoint(
                { x: bx, y: by },
                charGlobalCounter,
                s,
                cfg
              )
            );
          }
          polylines.push({
            points: ligPts,
            closed: false,
            kind: 'contour',
          });
        }

        // Convert glyph contours to plotter strokes according to fillStyle
        if (cfg.fillStyle === 'concentric_ink') {
          const spirals = generateContinuousContourSpiralForGlyph(
            rawContours,
            0.22,
            0.06
          );
          polylines.push(...spirals);
        } else if (cfg.fillStyle === 'double_contour') {
          const thinnedOuter = applyGlyphThinning(rawContours, 0.05);
          for (const c of thinnedOuter) {
            if (c.length >= 3) {
              polylines.push({
                points: [...c, { ...c[0] }],
                closed: true,
                kind: 'contour',
              });
            }
          }
          const thinnedInner = applyGlyphThinning(rawContours, 0.18);
          for (const c of thinnedInner) {
            if (c.length >= 3) {
              polylines.push({
                points: [...c, { ...c[0] }],
                closed: true,
                kind: 'hatch',
              });
            }
          }
        } else if (cfg.fillStyle === 'diagonal_shade') {
          const thinned = applyGlyphThinning(rawContours, 0.06);
          for (const c of thinned) {
            if (c.length >= 3) {
              polylines.push({
                points: [...c, { ...c[0] }],
                closed: true,
                kind: 'contour',
              });
            }
          }
          const hatches = generateScanlineHatch(thinned, 0.28, -45);
          polylines.push(...hatches);
        } else {
          // single_stroke (clean outline)
          const thinned = applyGlyphThinning(rawContours, 0.08);
          for (const c of thinned) {
            if (c.length >= 3) {
              polylines.push({
                points: [...c, { ...c[0] }],
                closed: true,
                kind: 'contour',
              });
            }
          }
        }

        if (isConnectableChar) {
          prevGlyphExitPt = {
            x: gMaxX - Math.min(0.35, (gMaxX - gMinX) * 0.12),
            y: glyphOriginY - fontSizeMm * 0.18,
          };
        } else {
          prevGlyphExitPt = null;
        }
      }

      const advMm =
        (glyph.advanceWidth || font.unitsPerEm * 0.45) *
          unitScale *
          scaleJitter +
        effectiveTrackingMm;
      cursorXMm += Math.max(fontSizeMm * 0.12, advMm);
    }

    // Optional notebook ruled line under each line of text
    if (cfg.notebookRuledLines) {
      const ruleY = baselineYMm + fontSizeMm * 0.18;
      polylines.push({
        points: [
          { x: padX * 0.6, y: ruleY },
          { x: Math.max(globalMaxX, cursorXMm + padX * 0.5), y: ruleY },
        ],
        closed: false,
        kind: 'hatch',
      });
    }
  }

  // Optional artistic signature flourish underline below the text
  if (cfg.underlineFlourish) {
    const flourishY = globalMaxY + fontSizeMm * 0.22;
    const wSpan = Math.max(18, globalMaxX - padX * 2);
    const fPts: Point2D[] = [];
    const steps = 48;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = padX + t * wSpan;
      const arch =
        -Math.sin(t * Math.PI) * (fontSizeMm * 0.22) +
        Math.sin(t * Math.PI * 3) * (fontSizeMm * 0.06);
      fPts.push(
        applyHumanVibrationToPoint(
          { x, y: flourishY + arch },
          999,
          i,
          cfg
        )
      );
    }
    polylines.push({ points: fPts, closed: false, kind: 'contour' });
    globalMaxY = flourishY + fontSizeMm * 0.35;
  }

  const finalW = Number(Math.max(20, globalMaxX + padX).toFixed(1));
  const finalH = Number(Math.max(12, globalMaxY + padY * 0.6).toFixed(1));

  // Optional decorative frame
  const framePolys = buildFramePolylines(finalW, finalH, cfg.frameStyle);
  polylines.push(...framePolys);

  return {
    polylines,
    computedWidthMm: finalW,
    computedHeightMm: finalH,
  };
}

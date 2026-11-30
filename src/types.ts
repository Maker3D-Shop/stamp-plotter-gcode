export interface Point2D {
  x: number;
  y: number;
  zOffset?: number;
  toneDarkness?: number;
}

export interface Polyline {
  points: Point2D[];
  closed: boolean;
  kind: 'contour' | 'hatch' | 'molecule';
  group?: string;
  toneDarkness?: number;
}

export type StampItemKind = 'stamp' | 'mandala' | 'image' | 'handwriting';

export type MandalaPresetId =
  | 'sacred_lotus'
  | 'geometric_star'
  | 'sunburst_filigree'
  | 'celtic_rose'
  | 'aztec_sun'
  | 'spirograph_flower'
  | 'labyrinth_zen';

export interface MandalaConfig {
  preset: MandalaPresetId;
  petals: number;
  rings: number;
  detailLevel: number;
  innerStar: boolean;
  outerDots: boolean;
  innerSpiralFill?: boolean;
}

export type ImageTraceMode =
  | 'pencil_realistic'
  | 'contour_flow_shading'
  | 'organic_scribble'
  | 'silhouette_only'
  | 'smart_edges'
  | 'multi_tone'
  | 'contours'
  | 'contours_and_fill'
  | 'cross_hatch'
  | 'halftone_hatch'
  | 'spiral_engraving';

export type ImagePresetSilhouetteId =
  | 'none'
  | 'realistic_rose'
  | 'airplane_jet'
  | 'butterfly'
  | 'heart_ribbon'
  | 'crown_royal'
  | 'star_compass'
  | 'chemistry_flask';

export interface ImageItemConfig {
  dataUrl: string;
  fileName: string;
  isSvg: boolean;
  rawSvgText?: string;
  traceMode: ImageTraceMode;
  threshold: number;
  edgeSensitivity?: number;
  brightness?: number;
  contrast?: number;
  blurRadius?: number;
  minAreaFilter?: number;
  autoRemoveBackground?: boolean;
  shadingLayersCount?: number;
  pencilZPressureEnabled?: boolean;
  invert: boolean;
  lineSpacingMm: number;
  smoothing: number;
  previewMode?: 'color_plus_vectors' | 'vectors_only' | 'split_compare';
  presetShapeId?: ImagePresetSilhouetteId;
  cachedLocalPolylines?: Polyline[];
}

export type HandwritingFontStyle =
  | 'cursive_connected_hello'
  | 'human_casual_hand'
  | 'school_script'
  | 'architect_clean'
  | 'calligraphy_bold';

export type HandwritingFillStyle =
  | 'single_stroke'
  | 'double_contour'
  | 'concentric_ink'
  | 'diagonal_shade';

export interface HandwritingConfig {
  text: string;
  fontStyle: HandwritingFontStyle;
  fillStyle: HandwritingFillStyle;
  fontSizeMm: number;
  lineSpacingMult: number;
  letterSpacingMm: number;
  slantDeg: number;
  connectCursiveLetters: boolean;
  humanPerfectionPct: number;
  baselineWaveMm: number;
  sizeJitterPct: number;
  angleJitterDeg: number;
  tremorAmplitudeMm: number;
  tremorFrequency: number;
  randomSeed: number;
  notebookRuledLines: boolean;
  underlineFlourish: boolean;
  frameStyle: 'none' | 'rounded_box' | 'double_badge' | 'ornate_corners';
}

export interface StampInstance {
  id: string;
  kind?: StampItemKind;
  label?: string;
  xMm: number;
  yMm: number;
  widthMm?: number;
  heightMm?: number;
  keepAspectRatio?: boolean;
  mirrorX?: boolean;
  mirrorY?: boolean;
  locked?: boolean;
  zOffsetItemMm?: number;
  passesCount?: number;
  rotationDeg: number;
  dezenaDia: string;
  unidadeDia: string;
  mes: string;
  ano: string;
  enabled: boolean;
  turma?: string | null;
  capitulo?: string | null;
  mandalaConfig?: MandalaConfig;
  imageConfig?: ImageItemConfig;
  handwritingConfig?: HandwritingConfig;
}

export type HatchMode =
  | 'contorno_concentrico_continuo'
  | 'contorno_mais_hatch'
  | 'apenas_contorno'
  | 'apenas_hatch';
export type MoleculePassMode = 'single' | 'double';

export interface PlotterConfig {
  presetId: string;
  bedWidthMm: number;
  bedHeightMm: number;
  penMode: 'z_axis' | 'servo_m3';
  autoHomeBeforePlot: boolean;
  homeMode:
    | 'BAMBU_A1_SAFE_QUICK'
    | 'BAMBU_A1_NATIVE_PLOTTER'
    | 'BAMBU_A1_FULL_RAW'
    | 'G28_SAFE_Z'
    | 'G28_XY_ONLY'
    | 'NONE';
  playBambuStartSound: boolean;
  bambuTexturedPeiOffset: boolean;
  zPenUpMm: number;
  zPenDownMm: number;
  zSafeTravelMm: number;
  servoCmdUp: string;
  servoCmdDown: string;
  dwellMs: number;
  feedrateDrawMmMin: number;
  feedrateTravelMmMin: number;
  feedrateZMmMin: number;
  penOffsetXMm: number;
  penOffsetYMm: number;
  globalScalePct: number;
  hatchMode: HatchMode;
  hatchSpacingMm: number;
  hatchAngleDeg: number;
  bezierToleranceMm: number;
  moleculePassMode: MoleculePassMode;
  optimizeNearestNeighbor: boolean;
  letterThinningMm: number;
  stampEffectEnabled: boolean;
  stampZVariationMm: number;
  autoGenerateGcode?: boolean;
  snapToGridMm?: number;
  penTipDiameterMm?: number;
  penInkColorHex?: string;
}

export interface GCodeSegment {
  type: 'G0' | 'G1';
  from: Point2D;
  to: Point2D;
  lengthMm: number;
  strokeIndex: number;
  toneDarkness?: number;
}

export interface GCodeResult {
  gcode: string;
  dryRunGcode: string;
  svg: string;
  segments: GCodeSegment[];
  stats: {
    totalLines: number;
    totalStrokes: number;
    drawDistanceMm: number;
    travelDistanceMm: number;
    penLifts: number;
    estimatedTimeSec: number;
    bboxPlotter: {
      minX: number;
      minY: number;
      maxX: number;
      maxY: number;
      width: number;
      height: number;
    };
    hasExtrusionE: boolean;
    hasHeating: boolean;
  };
}

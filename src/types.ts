export interface Point2D {
  x: number;
  y: number;
  zOffset?: number;
}

export interface Polyline {
  points: Point2D[];
  closed: boolean;
  kind: 'contour' | 'hatch' | 'molecule';
  group?: string;
}

export interface StampInstance {
  id: string;
  label?: string;
  xMm: number;
  yMm: number;
  rotationDeg: number;
  dezenaDia: string;
  unidadeDia: string;
  mes: string;
  ano: string;
  enabled: boolean;
  turma?: string | null;
  capitulo?: string | null;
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
}

export interface GCodeSegment {
  type: 'G0' | 'G1';
  from: Point2D;
  to: Point2D;
  lengthMm: number;
  strokeIndex: number;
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

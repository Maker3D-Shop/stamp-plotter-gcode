import React, { useEffect, useMemo, useRef, useState } from 'react';
import spec from '../data/stamp_geometry_spec.json';
import vistosData from '../data/vistos_processados.json';
import {
  GCodeResult,
  HandwritingConfig,
  HandwritingFillStyle,
  HandwritingFontStyle,
  HatchMode,
  ImageItemConfig,
  ImagePresetSilhouetteId,
  ImageTraceMode,
  MandalaConfig,
  MandalaPresetId,
  MoleculePassMode,
  PlotterConfig,
  StampInstance,
} from './types';
import {
  buildFastPreviewSegments,
  generateCompletePlotterOutput,
  getCachedItemLocalGeometry,
  LoadedFonts,
  loadLocalFonts,
} from './vectorEngine';
import {
  BUILTIN_SILHOUETTE_SVGS,
  MANDALA_PRESETS,
  vectorizeImageToPolylines,
} from './mandalaAndImageEngine';
import { HANDWRITING_TEXT_PRESETS } from './handwritingEngine';
import { PlotterCanvas } from './components/PlotterCanvas';
import { CatalogDrawer, ProcessedVisto } from './components/CatalogDrawer';
import { DirectSendModal } from './components/DirectSendModal';
import { MiniPlateMap } from './components/MiniPlateMap';
import { buildBambuGcode3mf } from './bambuSender';
import {
  Download,
  FileCode,
  FileImage,
  Frame,
  Copy,
  Check,
  Plus,
  Trash2,
  Layers,
  Sliders,
  Calendar,
  BookOpen,
  ShieldCheck,
  Sparkles,
  Send,
  Package,
  Flower2,
  Image as ImageIcon,
  Upload,
  RefreshCw,
  Zap,
  PenTool,
  Plane,
  FlipHorizontal,
  FlipVertical,
  Lock,
  Unlock,
  Dices,
} from 'lucide-react';

const PAPER_PRESETS = [
  { id: '256x256', label: 'Mesa 256×256 mm (Bambu Lab A1 — Padrão)', w: 256, h: 256 },
  { id: '220x220', label: 'Mesa 220×220 mm (Ender / Marlin / Golden)', w: 220, h: 220 },
  { id: '210x297', label: 'Folha A4 210×297 mm (Caderno / GRBL)', w: 210, h: 297 },
];

const STORAGE_KEY_STAMPS = 'stamp_plotter_saved_stamps_v2';
const STORAGE_KEY_SELECTED_ID = 'stamp_plotter_saved_selected_id_v2';
const STORAGE_KEY_CONFIG = 'stamp_plotter_saved_config_v3';
const STORAGE_KEY_FILENAME = 'stamp_plotter_saved_filename_v2';

export function App() {
  const [fonts, setFonts] = useState<LoadedFonts | null>(null);
  const [fontError, setFontError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'plotter' | 'catalog'>('plotter');
  const [showTravelG0, setShowTravelG0] = useState<boolean>(true);
  const [copiedGcode, setCopiedGcode] = useState<boolean>(false);
  const [isDirectSendOpen, setIsDirectSendOpen] = useState<boolean>(false);
  const [customFileName, setCustomFileName] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY_FILENAME) || '';
    } catch {
      return '';
    }
  });

  // Step 1: Stamps list (Date, Position X/Y, Rotation, Multi-stamps) persisted in localStorage
  const [stamps, setStamps] = useState<StampInstance[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_STAMPS);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return [
      {
        id: '1',
        label: 'Visto #08 (Golden Reference)',
        xMm: 50.0,
        yMm: 50.0,
        rotationDeg: 0,
        dezenaDia: '0',
        unidadeDia: '7',
        mes: 'OUT.',
        ano: '2026',
        enabled: true,
        turma: null,
        capitulo: 'Ref. Limpa',
      },
    ];
  });

  const [selectedStampId, setSelectedStampId] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY_SELECTED_ID) || '1';
    } catch {
      return '1';
    }
  });

  // Steps 2 & 3: Machine, Homing, Variable Pen Heights, Hatch & Molecule settings persisted in localStorage
  const defaultPreset =
    spec.presets_maquinas_plotter.find((p) => p.id === 'bambu_a1_z_pen') ||
    spec.presets_maquinas_plotter[1];
  const defaultConfigObj: PlotterConfig = {
    presetId: defaultPreset.id,
    bedWidthMm: defaultPreset.area_util_mm.x,
    bedHeightMm: defaultPreset.area_util_mm.y,
    penMode: 'z_axis',
    autoHomeBeforePlot: true,
    homeMode: 'BAMBU_A1_SAFE_QUICK',
    playBambuStartSound: true,
    bambuTexturedPeiOffset: true,
    zPenUpMm: defaultPreset.z_pen_up_mm ?? 5.0,
    zPenDownMm: defaultPreset.z_pen_down_mm ?? 0.0,
    zSafeTravelMm: defaultPreset.z_safe_travel_mm ?? 12.0,
    servoCmdUp: 'M3 S0',
    servoCmdDown: 'M3 S90',
    dwellMs: 150,
    feedrateDrawMmMin: defaultPreset.feedrate_desenho_mm_min,
    feedrateTravelMmMin: defaultPreset.feedrate_viagem_mm_min,
    feedrateZMmMin: defaultPreset.feedrate_z_mm_min ?? 600,
    penOffsetXMm: 0.0,
    penOffsetYMm: 0.0,
    globalScalePct: 100,
    hatchMode: 'contorno_concentrico_continuo',
    hatchSpacingMm: 0.18,
    hatchAngleDeg: spec.parametros_hatch_padrao.angulo_graus,
    bezierToleranceMm: spec.parametros_hatch_padrao.tolerancia_curva_bezier_mm,
    moleculePassMode: 'single',
    optimizeNearestNeighbor: true,
    letterThinningMm: 0.11,
    stampEffectEnabled: true,
    stampZVariationMm: 0.18,
    autoGenerateGcode: false,
  };

  const [config, setConfig] = useState<PlotterConfig>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_CONFIG);
      if (saved) {
        return { ...defaultConfigObj, ...JSON.parse(saved) };
      }
    } catch {
      // ignore
    }
    return defaultConfigObj;
  });

  //Committed snapshot for heavy G-Code string generation (modify first -> generate code after!)
  const [committedSnapshot, setCommittedSnapshot] = useState<{
    stamps: StampInstance[];
    config: PlotterConfig;
  }>(() => ({
    stamps,
    config,
  }));
  const [isGcodeDirty, setIsGcodeDirty] = useState<boolean>(false);
  const [isVectorizingImage, setIsVectorizingImage] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Persist Steps 1, 2, 3, and 4 automatically whenever they change
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_STAMPS, JSON.stringify(stamps));
    } catch {
      // ignore
    }
  }, [stamps]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_SELECTED_ID, selectedStampId);
    } catch {
      // ignore
    }
  }, [selectedStampId]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_CONFIG, JSON.stringify(config));
    } catch {
      // ignore
    }
  }, [config]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_FILENAME, customFileName);
    } catch {
      // ignore
    }
  }, [customFileName]);

  useEffect(() => {
    loadLocalFonts()
      .then((loaded) => setFonts(loaded))
      .catch((err) => setFontError(String(err)));
  }, []);

  const selectedStamp = useMemo(
    () => stamps.find((s) => s.id === selectedStampId) || stamps[0],
    [stamps, selectedStampId]
  );

  const updateSelectedStamp = (patch: Partial<StampInstance>) => {
    if (!selectedStamp) return;
    setStamps((prev) =>
      prev.map((s) => (s.id === selectedStamp.id ? { ...s, ...patch } : s))
    );
  };

  const handleApplyMachinePreset = (presetId: string) => {
    const found = spec.presets_maquinas_plotter.find((p) => p.id === presetId);
    if (!found) return;
    setConfig((prev) => ({
      ...prev,
      presetId: found.id,
      bedWidthMm: found.area_util_mm.x,
      bedHeightMm: found.area_util_mm.y,
      penMode: found.modo_caneta === 'servo_m3' ? 'servo_m3' : 'z_axis',
      zPenUpMm: found.z_pen_up_mm ?? prev.zPenUpMm,
      zPenDownMm: found.z_pen_down_mm ?? prev.zPenDownMm,
      zSafeTravelMm: found.z_safe_travel_mm ?? prev.zSafeTravelMm,
      servoCmdUp: found.servo_cmd_up ?? prev.servoCmdUp,
      servoCmdDown: found.servo_cmd_down ?? prev.servoCmdDown,
      dwellMs: found.dwell_ms ?? prev.dwellMs,
      feedrateDrawMmMin: found.feedrate_desenho_mm_min,
      feedrateTravelMmMin: found.feedrate_viagem_mm_min,
      feedrateZMmMin: found.feedrate_z_mm_min ?? prev.feedrateZMmMin,
    }));
  };

  // Load a single visto from the catalog
  const handleLoadSingleVisto = (v: ProcessedVisto, useSheetPos: boolean) => {
    const dStr = v.dia.padStart(2, '0');
    const newStamp: StampInstance = {
      id: String(Date.now()),
      label: `Visto #${String(v.id).padStart(2, '0')} (${v.data_completa})`,
      xMm: useSheetPos ? v.posicao_estimada_folha_mm.x_mm : 50.0,
      yMm: useSheetPos ? v.posicao_estimada_folha_mm.y_mm : 50.0,
      rotationDeg: 0,
      dezenaDia: dStr[0],
      unidadeDia: dStr[1],
      mes: v.mes,
      ano: v.ano,
      enabled: true,
      turma: v.turma_caderno,
      capitulo: v.anotacao_capitulo,
    };
    if (useSheetPos) {
      setConfig((prev) => ({ ...prev, bedWidthMm: 210, bedHeightMm: 297 }));
    }
    setStamps([newStamp]);
    setSelectedStampId(newStamp.id);
    setActiveTab('plotter');
  };

  // Import all 12 vistos batch from the catalog
  const handleImportAll12Vistos = () => {
    const vistos = vistosData.vistos as ProcessedVisto[];
    const batch: StampInstance[] = vistos.map((v) => {
      const dStr = v.dia.padStart(2, '0');
      // Convert sheet Y (top-down in photo) to plotter Y (bottom-up on A4 297mm)
      const yPlotter = Number((297 - v.posicao_estimada_folha_mm.y_mm - 15.05).toFixed(1));
      return {
        id: `visto_${v.id}`,
        label: `#${String(v.id).padStart(2, '0')} ${v.data_completa}`,
        xMm: v.posicao_estimada_folha_mm.x_mm,
        yMm: Math.max(5, yPlotter),
        rotationDeg: 0,
        dezenaDia: dStr[0],
        unidadeDia: dStr[1],
        mes: v.mes,
        ano: v.ano,
        enabled: true,
        turma: v.turma_caderno,
        capitulo: v.anotacao_capitulo,
      };
    });
    setConfig((prev) => ({ ...prev, bedWidthMm: 210, bedHeightMm: 297 }));
    setStamps(batch);
    setSelectedStampId(batch[0].id);
    setActiveTab('plotter');
  };

  // Reset to Golden Reference 07 OUT. 2026 (X=50, Y=50)
  const handleResetGolden = () => {
    const golden: StampInstance = {
      id: 'golden_08',
      label: 'Visto #08 (Golden 07 OUT. 2026)',
      xMm: 50.0,
      yMm: 50.0,
      rotationDeg: 0,
      dezenaDia: '0',
      unidadeDia: '7',
      mes: 'OUT.',
      ano: '2026',
      enabled: true,
      turma: null,
      capitulo: 'Ref. Limpa',
    };
    handleApplyMachinePreset('printer_3d_z_pen');
    setConfig((prev) => ({
      ...prev,
      hatchMode: 'contorno_mais_hatch',
      hatchSpacingMm: 0.25,
      hatchAngleDeg: 45,
      bezierToleranceMm: 0.04,
      moleculePassMode: 'single',
      globalScalePct: 100,
      penOffsetXMm: 0,
      penOffsetYMm: 0,
      optimizeNearestNeighbor: true,
    }));
    setStamps([golden]);
    setSelectedStampId(golden.id);
    setActiveTab('plotter');
  };

  // Fast 60 FPS live preview segments for the 2D Simulator & Mini Plate Map while dragging/modifying
  const livePreviewSegments = useMemo(() => {
    if (!fonts) return [];
    return buildFastPreviewSegments(fonts, stamps, config);
  }, [fonts, stamps, config]);

  // Mark G-code as dirty whenever live stamps/config differ from committedSnapshot
  useEffect(() => {
    if (config.autoGenerateGcode) {
      const timer = setTimeout(() => {
        setCommittedSnapshot({ stamps, config });
        setIsGcodeDirty(false);
      }, 320);
      return () => clearTimeout(timer);
    } else {
      setIsGcodeDirty(true);
    }
  }, [stamps, config]);

  const handleCommitAndGenerateGcode = (): GCodeResult | null => {
    const snap = { stamps, config };
    setCommittedSnapshot(snap);
    setIsGcodeDirty(false);
    if (!fonts) return null;
    return generateCompletePlotterOutput(fonts, snap.stamps, snap.config);
  };

  // Generate heavy G-code, dry-run, SVG, and stats ONLY from committedSnapshot (or on demand when exporting/sending)
  const result: GCodeResult | null = useMemo(() => {
    if (!fonts) return null;
    return generateCompletePlotterOutput(
      fonts,
      committedSnapshot.stamps,
      committedSnapshot.config
    );
  }, [fonts, committedSnapshot]);

  // Re-vectorize image item whenever its trace parameters or dimensions change
  const handleRevectorizeImageStamp = async (
    stampId: string,
    imgCfg: ImageItemConfig,
    wMm: number,
    hMm: number
  ) => {
    setIsVectorizingImage(true);
    try {
      const polys = await vectorizeImageToPolylines(imgCfg, wMm, hMm);
      setStamps((prev) =>
        prev.map((s) =>
          s.id === stampId
            ? {
                ...s,
                widthMm: wMm,
                heightMm: hMm,
                imageConfig: {
                  ...imgCfg,
                  cachedLocalPolylines: polys,
                },
              }
            : s
        )
      );
    } catch (err) {
      console.error('Erro ao vetorizar imagem:', err);
    } finally {
      setIsVectorizingImage(false);
    }
  };

  // Handle uploading an image (PNG, JPG, WebP, SVG) and creating/updating an image plotter piece
  const handleImageFileUpload = async (
    file: File,
    replaceCurrentItem = false
  ) => {
    const isSvg =
      file.type === 'image/svg+xml' ||
      file.name.toLowerCase().endsWith('.svg');

    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = (e) => reject(e);
      reader.readAsDataURL(file);
    });

    const rawSvgText = isSvg
      ? await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => resolve('');
          reader.readAsText(file);
        })
      : undefined;

    // Measure natural aspect ratio so initial mm size preserves image proportions
    let targetW = 70;
    let targetH = 70;
    try {
      const imgEl = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = (e) => reject(e);
        el.src = dataUrl;
      });
      if (imgEl.naturalWidth > 0 && imgEl.naturalHeight > 0) {
        const aspect = imgEl.naturalWidth / imgEl.naturalHeight;
        if (aspect >= 1) {
          targetW = 75;
          targetH = Number((75 / aspect).toFixed(1));
        } else {
          targetH = 75;
          targetW = Number((75 * aspect).toFixed(1));
        }
      }
    } catch {
      // fallback 70x70
    }

    const baseImgCfg: ImageItemConfig = {
      dataUrl,
      fileName: file.name,
      isSvg,
      rawSvgText,
      traceMode: isSvg ? 'contours' : 'pencil_realistic',
      threshold: 145,
      edgeSensitivity: 44,
      brightness: 0,
      contrast: 15,
      blurRadius: 0,
      minAreaFilter: 4,
      autoRemoveBackground: true,
      shadingLayersCount: 4,
      pencilZPressureEnabled: true,
      invert: false,
      lineSpacingMm: 0.65,
      smoothing: 1,
      cachedLocalPolylines: [],
    };

    setIsVectorizingImage(true);
    try {
      const polys = await vectorizeImageToPolylines(
        baseImgCfg,
        targetW,
        targetH
      );
      baseImgCfg.cachedLocalPolylines = polys;
    } finally {
      setIsVectorizingImage(false);
    }

    const cleanLabel = file.name.replace(/\.[^.]+$/, '');
    if (replaceCurrentItem && selectedStamp) {
      updateSelectedStamp({
        kind: 'image',
        label: `Imagem: ${cleanLabel}`,
        widthMm: targetW,
        heightMm: targetH,
        imageConfig: baseImgCfg,
      });
    } else {
      const newId = String(Date.now());
      const centerX = Number(
        Math.max(10, (config.bedWidthMm - targetW) / 2).toFixed(1)
      );
      const centerY = Number(
        Math.max(10, (config.bedHeightMm - targetH) / 2).toFixed(1)
      );
      const newStamp: StampInstance = {
        id: newId,
        kind: 'image',
        label: `Imagem: ${cleanLabel}`,
        xMm: centerX,
        yMm: centerY,
        widthMm: targetW,
        heightMm: targetH,
        rotationDeg: 0,
        dezenaDia: '0',
        unidadeDia: '7',
        mes: 'OUT.',
        ano: '2026',
        enabled: true,
        imageConfig: baseImgCfg,
      };
      setStamps((prev) => [...prev, newStamp]);
      setSelectedStampId(newId);
    }
  };

  // Add a new Parametric Mandala piece to the bed
  const handleAddMandalaPiece = (presetId: MandalaPresetId = 'sacred_lotus') => {
    const presetInfo =
      MANDALA_PRESETS.find((p) => p.id === presetId) || MANDALA_PRESETS[0];
    const sizeMm = 80;
    const newId = String(Date.now());
    const centerX = Number(
      Math.max(10, (config.bedWidthMm - sizeMm) / 2).toFixed(1)
    );
    const centerY = Number(
      Math.max(10, (config.bedHeightMm - sizeMm) / 2).toFixed(1)
    );
    const mandalaItem: StampInstance = {
      id: newId,
      kind: 'mandala',
      label: `Mandala: ${presetInfo.name}`,
      xMm: centerX,
      yMm: centerY,
      widthMm: sizeMm,
      heightMm: sizeMm,
      rotationDeg: 0,
      dezenaDia: '0',
      unidadeDia: '7',
      mes: 'OUT.',
      ano: '2026',
      enabled: true,
      mandalaConfig: {
        preset: presetInfo.id,
        petals: presetInfo.defaultPetals,
        rings: presetInfo.defaultRings,
        detailLevel: 2,
        innerStar: true,
        outerDots: true,
      },
    };
    setStamps((prev) => [...prev, mandalaItem]);
    setSelectedStampId(newId);
  };

  // Load the user's Realistic Pencil Rose photo (`./rosa_realista.jpg`) with Multi-Layer Graphite Pencil Shading
  const handleLoadRealisticRoseSample = async (replaceCurrent = false) => {
    const sizeW = 90;
    const sizeH = 85;
    const imgCfg: ImageItemConfig = {
      dataUrl: './rosa_realista.jpg',
      fileName: 'rosa_realista_lapis.jpg',
      isSvg: false,
      traceMode: 'pencil_realistic',
      threshold: 148,
      edgeSensitivity: 44,
      brightness: 0,
      contrast: 18,
      blurRadius: 0,
      minAreaFilter: 4,
      autoRemoveBackground: true,
      shadingLayersCount: 4,
      pencilZPressureEnabled: true,
      invert: false,
      lineSpacingMm: 0.65,
      smoothing: 1,
      previewMode: 'color_plus_vectors',
      presetShapeId: 'realistic_rose',
      cachedLocalPolylines: [],
    };
    setIsVectorizingImage(true);
    try {
      imgCfg.cachedLocalPolylines = await vectorizeImageToPolylines(
        imgCfg,
        sizeW,
        sizeH
      );
    } finally {
      setIsVectorizingImage(false);
    }

    if (replaceCurrent && selectedStamp) {
      updateSelectedStamp({
        kind: 'image',
        label: 'Rosa Realista a Lápis (Sombreada)',
        widthMm: sizeW,
        heightMm: sizeH,
        imageConfig: imgCfg,
      });
    } else {
      const newId = String(Date.now());
      const centerX = Number(
        Math.max(10, (config.bedWidthMm - sizeW) / 2).toFixed(1)
      );
      const centerY = Number(
        Math.max(10, (config.bedHeightMm - sizeH) / 2).toFixed(1)
      );
      const newItem: StampInstance = {
        id: newId,
        kind: 'image',
        label: 'Rosa Realista a Lápis (Sombreada)',
        xMm: centerX,
        yMm: centerY,
        widthMm: sizeW,
        heightMm: sizeH,
        rotationDeg: 0,
        dezenaDia: '0',
        unidadeDia: '7',
        mes: 'OUT.',
        ano: '2026',
        enabled: true,
        imageConfig: imgCfg,
      };
      setStamps((prev) => [...prev, newItem]);
      setSelectedStampId(newId);
    }
  };

  // Load a built-in ready-to-plot Vector Silhouette (Airplane, Butterfly, Heart, Crown, Compass, Flask)
  const handleLoadBuiltinSilhouette = async (
    shapeId: ImagePresetSilhouetteId,
    replaceCurrent = false
  ) => {
    const found = BUILTIN_SILHOUETTE_SVGS.find((s) => s.id === shapeId);
    if (!found) return;
    const svgDataUrl = `data:image/svg+xml;utf8,${encodeURIComponent(found.svg)}`;
    const sizeMm = 70;
    const imgCfg: ImageItemConfig = {
      dataUrl: svgDataUrl,
      fileName: `${found.name}.svg`,
      isSvg: true,
      rawSvgText: found.svg,
      traceMode: 'silhouette_only',
      threshold: 145,
      edgeSensitivity: 42,
      brightness: 0,
      contrast: 0,
      blurRadius: 0,
      minAreaFilter: 4,
      invert: false,
      lineSpacingMm: 0.7,
      smoothing: 1,
      previewMode: 'color_plus_vectors',
      presetShapeId: shapeId,
      cachedLocalPolylines: [],
    };
    setIsVectorizingImage(true);
    try {
      imgCfg.cachedLocalPolylines = await vectorizeImageToPolylines(
        imgCfg,
        sizeMm,
        sizeMm
      );
    } finally {
      setIsVectorizingImage(false);
    }

    if (replaceCurrent && selectedStamp) {
      updateSelectedStamp({
        kind: 'image',
        label: found.name,
        widthMm: sizeMm,
        heightMm: sizeMm,
        imageConfig: imgCfg,
      });
    } else {
      const newId = String(Date.now());
      const centerX = Number(
        Math.max(10, (config.bedWidthMm - sizeMm) / 2).toFixed(1)
      );
      const centerY = Number(
        Math.max(10, (config.bedHeightMm - sizeMm) / 2).toFixed(1)
      );
      const newItem: StampInstance = {
        id: newId,
        kind: 'image',
        label: found.name,
        xMm: centerX,
        yMm: centerY,
        widthMm: sizeMm,
        heightMm: sizeMm,
        rotationDeg: 0,
        dezenaDia: '0',
        unidadeDia: '7',
        mes: 'OUT.',
        ano: '2026',
        enabled: true,
        imageConfig: imgCfg,
      };
      setStamps((prev) => [...prev, newItem]);
      setSelectedStampId(newId);
    }
  };

  // Add a new Human Handwriting / Connected Cursive ("hello" Apple style) piece
  const handleAddHandwritingPiece = () => {
    const newId = String(Date.now());
    const defaultHw: HandwritingConfig = {
      text: 'hello\nEducação com coração!',
      fontStyle: 'cursive_connected_hello',
      fillStyle: 'single_stroke',
      fontSizeMm: 11,
      lineSpacingMult: 1.45,
      letterSpacingMm: 0.0,
      slantDeg: 4,
      connectCursiveLetters: true,
      humanPerfectionPct: 84,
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
    const hwItem: StampInstance = {
      id: newId,
      kind: 'handwriting',
      label: 'Escrita Humana / Cursiva',
      xMm: 60,
      yMm: 110,
      widthMm: 95,
      heightMm: 34,
      rotationDeg: 0,
      dezenaDia: '0',
      unidadeDia: '7',
      mes: 'OUT.',
      ano: '2026',
      enabled: true,
      handwritingConfig: defaultHw,
    };
    setStamps((prev) => [...prev, hwItem]);
    setSelectedStampId(newId);
  };

  // Duplicate currently selected piece on the plate
  const handleDuplicateSelectedPiece = () => {
    if (!selectedStamp) return;
    const newId = String(Date.now());
    const copy: StampInstance = {
      ...JSON.parse(JSON.stringify(selectedStamp)),
      id: newId,
      label: `${selectedStamp.label || 'Peça'} (Cópia)`,
      xMm: Number(
        Math.min(config.bedWidthMm - 25, selectedStamp.xMm + 20).toFixed(1)
      ),
      yMm: Number(Math.max(10, selectedStamp.yMm - 15).toFixed(1)),
    };
    setStamps((prev) => [...prev, copy]);
    setSelectedStampId(newId);
  };

  // Download helper
  const downloadFile = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const defaultFileBaseName = useMemo(() => {
    const active = stamps.filter((s) => s.enabled);
    if (active.length === 1) {
      const s = active[0];
      if (s.kind === 'mandala') {
        return `plotter_mandala_${s.mandalaConfig?.preset || 'sagrada'}_${s.widthMm || 80}mm`;
      }
      if (s.kind === 'image') {
        const slug = (s.imageConfig?.fileName || 'imagem')
          .replace(/\.[^.]+$/, '')
          .replace(/[^a-zA-Z0-9_-]+/g, '_');
        return `plotter_img_${slug}`;
      }
      return `carimbo_${s.dezenaDia}${s.unidadeDia}_${s.mes.replace('.', '')}_${s.ano}`;
    }
    return `plotter_lote_${active.length}_pecas`;
  }, [stamps]);

  const effectiveFileBaseName = useMemo(() => {
    const cleaned = customFileName
      .trim()
      .replace(/\.(gcode\.3mf|gcode|3mf|svg)$/i, '')
      .replace(/[<>:"/\\|?*]+/g, '_');
    return cleaned || defaultFileBaseName;
  }, [customFileName, defaultFileBaseName]);

  if (fontError) {
    return (
      <div className="min-h-screen bg-slate-950 text-red-400 flex items-center justify-center p-6">
        <div className="bg-slate-900 border border-red-800 rounded-xl p-6 max-w-lg space-y-2">
          <h1 className="text-lg font-bold text-white">Erro ao carregar fontes locais (.ttf)</h1>
          <p className="text-sm">{fontError}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Top Header */}
      <header className="border-b border-slate-800 bg-slate-900/80 backdrop-blur sticky top-0 z-30">
        <div className="max-w-[1600px] mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-indigo-600 flex items-center justify-center font-black text-white shadow">
              SP
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-tight text-white">
                  StampPlotter G-Code
                </h1>
                <span className="px-2 py-0.5 text-[11px] font-semibold rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  1:1 Calibrado (29.0 × 15.05 mm)
                </span>
                <span className="px-2 py-0.5 text-[11px] font-semibold rounded-full bg-sky-500/15 text-sky-300 border border-sky-500/30">
                  Bambu Lab A1 (256×256 mm)
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Plotter 2D para Bambu Lab A1 (Caneta no Eixo Z) • Carimbo Profª Maisa (Molécula de Serotonina + Data Dinâmica)
              </p>
            </div>
          </div>

          {/* Navigation Tabs & Quick Golden Preset */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => {
                handleCommitAndGenerateGcode();
                setIsDirectSendOpen(true);
              }}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold shadow-lg transition"
              title="Enviar direto para a Bambu Lab A1 via Wi-Fi LAN, pacote .gcode.3mf ou USB Web Serial"
            >
              <Send className="w-3.5 h-3.5" />
              Enviar p/ Bambu Lab A1
            </button>

            <button
              onClick={() => handleApplyMachinePreset('bambu_a1_z_pen')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition ${
                config.presetId === 'bambu_a1_z_pen'
                  ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
                  : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
              }`}
              title="Ativar Preset Bambu Lab A1 (Mesa 256×256 mm, Z Seguro 12 mm, Desenho 1500 mm/min, Viagem 4000 mm/min)"
            >
              Bambu Lab A1 (256mm)
            </button>

            <button
              onClick={handleResetGolden}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 text-xs font-semibold transition"
              title="Restaurar configuração exata do Arquivo Golden (07 OUT. 2026 em X=50, Y=50)"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Preset Golden (07 OUT. 2026)
            </button>

            <div className="flex bg-slate-950 p-1 rounded-lg border border-slate-800">
              <button
                onClick={() => setActiveTab('plotter')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition ${
                  activeTab === 'plotter'
                    ? 'bg-indigo-600 text-white shadow'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Sliders className="w-3.5 h-3.5" />
                Estúdio Plotter & Simulador
              </button>
              <button
                onClick={() => setActiveTab('catalog')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition ${
                  activeTab === 'catalog'
                    ? 'bg-indigo-600 text-white shadow'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                Catálogo dos 12 Vistos Processados
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-[1600px] w-full mx-auto px-4 py-5">
        {!fonts || !result ? (
          <div className="h-96 flex items-center justify-center text-slate-400 text-sm">
            Carregando motor vetorial e fontes locais (DejaVuSans-Bold, NotoSans-SemiBold, LiberationSansNarrow-Bold)...
          </div>
        ) : activeTab === 'catalog' ? (
          <CatalogDrawer
            onLoadSingleVisto={handleLoadSingleVisto}
            onImportAllBatch={handleImportAll12Vistos}
          />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* LEFT COLUMN: Controls (5 cols on lg) */}
            <div className="lg:col-span-5 space-y-4">
              {/* 1. Dynamic Piece Editor: Carimbo 1:1, Mandala Generator, or Image/SVG Vectorizer */}
              <section className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-indigo-400 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5" />
                    1. Peça do Plotter (Carimbo, Mandala ou Imagem) & Posição
                  </h2>
                  <span className="text-[11px] font-mono text-emerald-400">
                    Edição 60 FPS sem travar
                  </span>
                </div>

                {/* Hidden File Input for Image / SVG Upload */}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml,.svg,.png,.jpg,.jpeg,.webp"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      const replaceCurr =
                        (selectedStamp?.kind || 'stamp') === 'image';
                      handleImageFileUpload(file, replaceCurr);
                    }
                    e.target.value = '';
                  }}
                  className="hidden"
                />

                {selectedStamp && (
                  <>
                    {/* Mode Switcher for Selected Piece: Carimbo | Mandala | Imagem / Silhueta | Escrita Humana & Cursiva */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800">
                      <button
                        type="button"
                        onClick={() =>
                          updateSelectedStamp({
                            kind: 'stamp',
                            label: `Carimbo ${selectedStamp.dezenaDia}${selectedStamp.unidadeDia} ${selectedStamp.mes} ${selectedStamp.ano}`,
                          })
                        }
                        className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-bold transition ${
                          (selectedStamp.kind || 'stamp') === 'stamp'
                            ? 'bg-indigo-600 text-white shadow'
                            : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
                        }`}
                      >
                        <Calendar className="w-3.5 h-3.5" />
                        Carimbo Profª
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const defaultMandala: MandalaConfig =
                            selectedStamp.mandalaConfig || {
                              preset: 'sacred_lotus',
                              petals: 12,
                              rings: 5,
                              detailLevel: 2,
                              innerStar: true,
                              outerDots: true,
                            };
                          updateSelectedStamp({
                            kind: 'mandala',
                            label: 'Mandala Sagrada',
                            widthMm: selectedStamp.widthMm || 80,
                            heightMm: selectedStamp.heightMm || 80,
                            mandalaConfig: defaultMandala,
                          });
                        }}
                        className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-bold transition ${
                          selectedStamp.kind === 'mandala'
                            ? 'bg-amber-600 text-white shadow'
                            : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
                        }`}
                      >
                        <Flower2 className="w-3.5 h-3.5" />
                        Mandala
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (!selectedStamp.imageConfig) {
                            handleLoadRealisticRoseSample(true);
                          } else {
                            updateSelectedStamp({
                              kind: 'image',
                              widthMm: selectedStamp.widthMm || 85,
                              heightMm: selectedStamp.heightMm || 85,
                            });
                          }
                        }}
                        className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-bold transition ${
                          selectedStamp.kind === 'image'
                            ? 'bg-emerald-600 text-white shadow'
                            : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
                        }`}
                      >
                        <ImageIcon className="w-3.5 h-3.5" />
                        Desenho / Imagem
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const defaultHw: HandwritingConfig =
                            selectedStamp.handwritingConfig || {
                              text: 'hello\nEducação com coração!',
                              fontStyle: 'cursive_connected_hello',
                              fillStyle: 'single_stroke',
                              fontSizeMm: 11,
                              lineSpacingMult: 1.45,
                              letterSpacingMm: 0.0,
                              slantDeg: 4,
                              connectCursiveLetters: true,
                              humanPerfectionPct: 84,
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
                          updateSelectedStamp({
                            kind: 'handwriting',
                            label: 'Escrita Humana / Cursiva',
                            widthMm: selectedStamp.widthMm || 95,
                            heightMm: selectedStamp.heightMm || 34,
                            handwritingConfig: defaultHw,
                          });
                        }}
                        className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-bold transition ${
                          selectedStamp.kind === 'handwriting'
                            ? 'bg-pink-600 text-white shadow'
                            : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
                        }`}
                      >
                        <PenTool className="w-3.5 h-3.5" />
                        Escrita Humana
                      </button>
                    </div>

                    {/* A) CARIMBO MODE CONTROLS */}
                    {(selectedStamp.kind || 'stamp') === 'stamp' && (
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                        <div>
                          <label className="block text-[11px] text-slate-400 mb-1">
                            Dia Rápido
                          </label>
                          <select
                            value={`${selectedStamp.dezenaDia}${selectedStamp.unidadeDia}`}
                            onChange={(e) => {
                              const val = e.target.value;
                              updateSelectedStamp({
                                dezenaDia: val[0],
                                unidadeDia: val[1],
                              });
                            }}
                            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono text-white"
                          >
                            {Array.from({ length: 31 }, (_, i) =>
                              String(i + 1).padStart(2, '0')
                            ).map((d) => (
                              <option key={d} value={d}>
                                Dia {d}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] text-slate-400 mb-1">
                            Dezena (X=3.85)
                          </label>
                          <select
                            value={selectedStamp.dezenaDia}
                            onChange={(e) =>
                              updateSelectedStamp({ dezenaDia: e.target.value })
                            }
                            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono text-white"
                          >
                            {spec.linha_data_dinamica.opcoes_digitos.map((d) => (
                              <option key={d} value={d}>
                                {d}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] text-slate-400 mb-1">
                            Unidade (X=7.55)
                          </label>
                          <select
                            value={selectedStamp.unidadeDia}
                            onChange={(e) =>
                              updateSelectedStamp({
                                unidadeDia: e.target.value,
                              })
                            }
                            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono text-white"
                          >
                            {spec.linha_data_dinamica.opcoes_digitos.map((d) => (
                              <option key={d} value={d}>
                                {d}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] text-slate-400 mb-1">
                            Mês (X=14.30)
                          </label>
                          <select
                            value={selectedStamp.mes}
                            onChange={(e) =>
                              updateSelectedStamp({ mes: e.target.value })
                            }
                            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono text-white"
                          >
                            {spec.linha_data_dinamica.opcoes_meses.map((m) => (
                              <option key={m} value={m}>
                                {m}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] text-slate-400 mb-1">
                            Ano (X=23.10)
                          </label>
                          <input
                            type="text"
                            maxLength={4}
                            value={selectedStamp.ano}
                            onChange={(e) =>
                              updateSelectedStamp({ ano: e.target.value })
                            }
                            list="anos-padrao"
                            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono text-white"
                          />
                          <datalist id="anos-padrao">
                            <option value="2026" />
                            <option value="2027" />
                          </datalist>
                        </div>
                      </div>
                    )}

                    {/* B) MANDALA GENERATOR CONTROLS */}
                    {selectedStamp.kind === 'mandala' && (
                      <div className="bg-slate-950/85 border border-amber-500/30 rounded-xl p-3 space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                            <Flower2 className="w-3.5 h-3.5" />
                            Estúdio Gerador de Mandalas Vetoriais
                          </span>
                          <span className="text-[10px] font-mono text-amber-400">
                            Traço Contínuo p/ Plotter
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div className="sm:col-span-2">
                            <label className="block text-[11px] text-slate-400 mb-1">
                              Estilo de Mandala
                            </label>
                            <select
                              value={
                                selectedStamp.mandalaConfig?.preset ||
                                'sacred_lotus'
                              }
                              onChange={(e) => {
                                const presetId = e.target
                                  .value as MandalaPresetId;
                                const pInfo =
                                  MANDALA_PRESETS.find(
                                    (p) => p.id === presetId
                                  ) || MANDALA_PRESETS[0];
                                updateSelectedStamp({
                                  label: `Mandala: ${pInfo.name}`,
                                  mandalaConfig: {
                                    ...(selectedStamp.mandalaConfig || {
                                      detailLevel: 2,
                                      innerStar: true,
                                      outerDots: true,
                                    }),
                                    preset: presetId,
                                    petals: pInfo.defaultPetals,
                                    rings: pInfo.defaultRings,
                                  },
                                });
                              }}
                              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                            >
                              {MANDALA_PRESETS.map((mp) => (
                                <option key={mp.id} value={mp.id}>
                                  ★ {mp.name} — {mp.description}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <div className="flex justify-between text-[11px] mb-1">
                              <span className="text-slate-400">
                                Pétalas / Pontas:
                              </span>
                              <span className="font-mono font-bold text-amber-300">
                                {selectedStamp.mandalaConfig?.petals ?? 12}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={4}
                              max={36}
                              step={2}
                              value={selectedStamp.mandalaConfig?.petals ?? 12}
                              onChange={(e) =>
                                updateSelectedStamp({
                                  mandalaConfig: {
                                    ...(selectedStamp.mandalaConfig || {
                                      preset: 'sacred_lotus',
                                      rings: 5,
                                      detailLevel: 2,
                                      innerStar: true,
                                      outerDots: true,
                                    }),
                                    petals: Number(e.target.value),
                                  },
                                })
                              }
                              className="w-full accent-amber-500 cursor-pointer"
                            />
                          </div>

                          <div>
                            <div className="flex justify-between text-[11px] mb-1">
                              <span className="text-slate-400">
                                Anéis Concêntricos:
                              </span>
                              <span className="font-mono font-bold text-amber-300">
                                {selectedStamp.mandalaConfig?.rings ?? 5}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={2}
                              max={10}
                              step={1}
                              value={selectedStamp.mandalaConfig?.rings ?? 5}
                              onChange={(e) =>
                                updateSelectedStamp({
                                  mandalaConfig: {
                                    ...(selectedStamp.mandalaConfig || {
                                      preset: 'sacred_lotus',
                                      petals: 12,
                                      detailLevel: 2,
                                      innerStar: true,
                                      outerDots: true,
                                    }),
                                    rings: Number(e.target.value),
                                  },
                                })
                              }
                              className="w-full accent-amber-500 cursor-pointer"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] text-slate-400 mb-1">
                              Diâmetro / Tamanho (mm)
                            </label>
                            <input
                              type="number"
                              min={15}
                              max={240}
                              step={5}
                              value={selectedStamp.widthMm || 80}
                              onChange={(e) => {
                                const sz = Math.max(
                                  10,
                                  Math.min(245, Number(e.target.value))
                                );
                                updateSelectedStamp({
                                  widthMm: sz,
                                  heightMm: sz,
                                });
                              }}
                              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-white"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] text-slate-400 mb-1">
                              Nível de Detalhe / Filigrana
                            </label>
                            <select
                              value={
                                selectedStamp.mandalaConfig?.detailLevel ?? 2
                              }
                              onChange={(e) =>
                                updateSelectedStamp({
                                  mandalaConfig: {
                                    ...(selectedStamp.mandalaConfig || {
                                      preset: 'sacred_lotus',
                                      petals: 12,
                                      rings: 5,
                                      innerStar: true,
                                      outerDots: true,
                                    }),
                                    detailLevel: Number(e.target.value),
                                  },
                                })
                              }
                              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                            >
                              <option value={1}>1 — Simples & Rápida</option>
                              <option value={2}>2 — Detalhada (Padrão)</option>
                              <option value={3}>3 — Alta Complexidade</option>
                            </select>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-slate-300">
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={
                                selectedStamp.mandalaConfig?.innerStar ?? true
                              }
                              onChange={(e) =>
                                updateSelectedStamp({
                                  mandalaConfig: {
                                    ...(selectedStamp.mandalaConfig || {
                                      preset: 'sacred_lotus',
                                      petals: 12,
                                      rings: 5,
                                      detailLevel: 2,
                                      outerDots: true,
                                    }),
                                    innerStar: e.target.checked,
                                  },
                                })
                              }
                              className="accent-amber-500"
                            />
                            <span>Estrela Central</span>
                          </label>

                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={
                                selectedStamp.mandalaConfig?.outerDots ?? true
                              }
                              onChange={(e) =>
                                updateSelectedStamp({
                                  mandalaConfig: {
                                    ...(selectedStamp.mandalaConfig || {
                                      preset: 'sacred_lotus',
                                      petals: 12,
                                      rings: 5,
                                      detailLevel: 2,
                                      innerStar: true,
                                    }),
                                    outerDots: e.target.checked,
                                  },
                                })
                              }
                              className="accent-amber-500"
                            />
                            <span>Coroa de Pérolas Externa</span>
                          </label>
                        </div>
                      </div>
                    )}

                    {/* C) IMAGE / SVG / SILHOUETTE VECTORIZER CONTROLS */}
                    {selectedStamp.kind === 'image' && (
                      <div className="bg-slate-950/85 border border-emerald-500/30 rounded-xl p-3 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                            <ImageIcon className="w-3.5 h-3.5" />
                            Vetorizador de Imagem, Silhueta & Fotos Coloridas
                          </span>
                          <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold shadow transition"
                          >
                            <Upload className="w-3 h-3" />
                            Enviar Minha Foto / SVG
                          </button>
                        </div>

                        {/* Quick Built-in Realistic Rose + Silhouettes Bar */}
                        <div className="space-y-1.5">
                          <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold block">
                            Desenho Realista Sombreado a Lápis & Silhuetas Prontas em 1 Clique:
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleLoadRealisticRoseSample(true)}
                              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-bold transition shadow ${
                                selectedStamp.imageConfig?.presetShapeId ===
                                'realistic_rose'
                                  ? 'bg-rose-500/30 border-rose-400 text-rose-200'
                                  : 'bg-rose-950/50 border-rose-500/40 text-rose-300 hover:bg-rose-900/50'
                              }`}
                            >
                              <Sparkles className="w-3.5 h-3.5" />
                              🌹 Sua Rosa Realista a Lápis (Sombreada)
                            </button>

                            {BUILTIN_SILHOUETTE_SVGS.map((sh) => (
                              <button
                                key={sh.id}
                                type="button"
                                onClick={() =>
                                  handleLoadBuiltinSilhouette(sh.id, true)
                                }
                                className={`flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-medium transition ${
                                  selectedStamp.imageConfig?.presetShapeId ===
                                  sh.id
                                    ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200 font-bold'
                                    : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
                                }`}
                              >
                                <Plane className="w-3 h-3" />
                                {sh.name}
                              </button>
                            ))}
                          </div>
                        </div>

                        {selectedStamp.imageConfig ? (
                          <>
                            {/* Side-by-Side Color Original + Extracted Vector Overlay Preview (with realistic graphite tone opacity!) */}
                            <div className="grid grid-cols-2 gap-2.5 bg-slate-900/90 border border-slate-800 rounded-xl p-2.5">
                              <div className="space-y-1">
                                <span className="text-[10px] font-semibold text-slate-400 block">
                                  1. Imagem Original (Referência):
                                </span>
                                <div className="h-32 bg-slate-950 rounded-lg border border-slate-800 flex items-center justify-center p-1.5 overflow-hidden">
                                  <img
                                    src={selectedStamp.imageConfig.dataUrl}
                                    alt={selectedStamp.imageConfig.fileName}
                                    className="max-h-full max-w-full object-contain rounded"
                                  />
                                </div>
                              </div>

                              <div className="space-y-1">
                                <span className="text-[10px] font-semibold text-emerald-400 block">
                                  2. Prévia do Sombreamento ({selectedStamp.imageConfig.cachedLocalPolylines?.length || 0} traços):
                                </span>
                                <div className="h-32 bg-slate-950 rounded-lg border border-emerald-500/30 flex items-center justify-center p-1.5 overflow-hidden">
                                  <svg
                                    viewBox={`0 0 ${selectedStamp.widthMm || 70} ${selectedStamp.heightMm || 70}`}
                                    className="w-full h-full"
                                  >
                                    {(
                                      selectedStamp.imageConfig
                                        .cachedLocalPolylines || []
                                    ).map((poly, pIdx) => {
                                      if (poly.points.length < 2) return null;
                                      const d = poly.points
                                        .map(
                                          (pt, i) =>
                                            `${i === 0 ? 'M' : 'L'}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`
                                        )
                                        .join('');
                                      const tone = poly.toneDarkness ?? 0.85;
                                      const op = Math.max(
                                        0.24,
                                        Math.min(1, tone)
                                      );
                                      return (
                                        <path
                                          key={pIdx}
                                          d={d}
                                          fill="none"
                                          stroke="#e2e8f0"
                                          strokeOpacity={op}
                                          strokeWidth={
                                            0.22 + tone * 0.25
                                          }
                                          strokeLinecap="round"
                                          strokeLinejoin="round"
                                        />
                                      );
                                    })}
                                  </svg>
                                </div>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              <div className="sm:col-span-2">
                                <label className="block text-[11px] text-slate-400 mb-1">
                                  Técnica de Desenho / Sombreamento da Imagem
                                </label>
                                <select
                                  value={selectedStamp.imageConfig.traceMode}
                                  onChange={(e) => {
                                    const nextCfg: ImageItemConfig = {
                                      ...selectedStamp.imageConfig!,
                                      traceMode: e.target
                                        .value as ImageTraceMode,
                                    };
                                    handleRevectorizeImageStamp(
                                      selectedStamp.id,
                                      nextCfg,
                                      selectedStamp.widthMm || 70,
                                      selectedStamp.heightMm || 70
                                    );
                                  }}
                                  className="w-full bg-slate-900 border border-emerald-500/40 rounded-lg px-2.5 py-1.5 text-xs text-white font-medium"
                                >
                                  <option value="pencil_realistic">
                                    ★ 1. Esboço Realista a Lápis Multi-Camadas (Ideal p/ Rosa Sombreada & Desenhos Realistas!)
                                  </option>
                                  <option value="contour_flow_shading">
                                    ★ 2. Sombreamento Seguindo o Fluxo das Pétalas (Curvas 3D Direcionais)
                                  </option>
                                  <option value="organic_scribble">
                                    ★ 3. Esfumado Orgânico em Loops de Grafite (Scribble Artístico Contínuo)
                                  </option>
                                  <option value="silhouette_only">
                                    ★ 4. Apenas Silhueta Externa (Ex.: Avião, Recorte Limpo sem detalhes internos)
                                  </option>
                                  <option value="smart_edges">
                                    ★ 5. Bordas Inteligentes p/ Fotos Coloridas (Detector Sobel)
                                  </option>
                                  <option value="multi_tone">
                                    6. Multi-Tons Fotográfico (3 Camadas de Isolinhas)
                                  </option>
                                  <option value="contours">
                                    7. Contornos Completos (Internos + Externos p/ Mandalas e Logos)
                                  </option>
                                  <option value="contours_and_fill">
                                    8. Contornos + Preenchimento Sólido
                                  </option>
                                  <option value="cross_hatch">
                                    9. Hachura Cruzada X/Y
                                  </option>
                                  <option value="halftone_hatch">
                                    10. Ondas Artísticas (Halftone)
                                  </option>
                                  <option value="spiral_engraving">
                                    11. Gravura em Espiral Contínua
                                  </option>
                                </select>
                              </div>

                              <div className="grid grid-cols-2 gap-2">
                                <div>
                                  <label className="block text-[11px] text-slate-400 mb-1">
                                    Largura (mm)
                                  </label>
                                  <input
                                    type="number"
                                    min={10}
                                    max={245}
                                    step={2}
                                    value={selectedStamp.widthMm || 70}
                                    onChange={(e) => {
                                      const newW = Math.max(
                                        10,
                                        Math.min(245, Number(e.target.value))
                                      );
                                      const oldW = selectedStamp.widthMm || 70;
                                      const oldH = selectedStamp.heightMm || 70;
                                      const newH = Number(
                                        ((newW / oldW) * oldH).toFixed(1)
                                      );
                                      handleRevectorizeImageStamp(
                                        selectedStamp.id,
                                        selectedStamp.imageConfig!,
                                        newW,
                                        newH
                                      );
                                    }}
                                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono text-white"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[11px] text-slate-400 mb-1">
                                    Altura (mm)
                                  </label>
                                  <input
                                    type="number"
                                    min={10}
                                    max={245}
                                    step={2}
                                    value={selectedStamp.heightMm || 70}
                                    onChange={(e) => {
                                      const newH = Math.max(
                                        10,
                                        Math.min(245, Number(e.target.value))
                                      );
                                      handleRevectorizeImageStamp(
                                        selectedStamp.id,
                                        selectedStamp.imageConfig!,
                                        selectedStamp.widthMm || 70,
                                        newH
                                      );
                                    }}
                                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono text-white"
                                  />
                                </div>
                              </div>

                              {selectedStamp.imageConfig.traceMode ===
                              'smart_edges' ? (
                                <div>
                                  <div className="flex justify-between text-[11px] mb-1">
                                    <span className="text-slate-400">
                                      Sensibilidade de Bordas (Foto Colorida):
                                    </span>
                                    <span className="font-mono font-bold text-emerald-400">
                                      {selectedStamp.imageConfig
                                        .edgeSensitivity ?? 42}
                                    </span>
                                  </div>
                                  <input
                                    type="range"
                                    min={12}
                                    max={120}
                                    step={2}
                                    value={
                                      selectedStamp.imageConfig
                                        .edgeSensitivity ?? 42
                                    }
                                    onChange={(e) => {
                                      const nextCfg: ImageItemConfig = {
                                        ...selectedStamp.imageConfig!,
                                        edgeSensitivity: Number(e.target.value),
                                      };
                                      handleRevectorizeImageStamp(
                                        selectedStamp.id,
                                        nextCfg,
                                        selectedStamp.widthMm || 70,
                                        selectedStamp.heightMm || 70
                                      );
                                    }}
                                    className="w-full accent-emerald-500 cursor-pointer"
                                  />
                                </div>
                              ) : (
                                <div>
                                  <div className="flex justify-between text-[11px] mb-1">
                                    <span className="text-slate-400">
                                      Corte de Luz / Sombra:
                                    </span>
                                    <span className="font-mono font-bold text-emerald-400">
                                      {selectedStamp.imageConfig.threshold}
                                    </span>
                                  </div>
                                  <input
                                    type="range"
                                    min={20}
                                    max={240}
                                    step={5}
                                    value={selectedStamp.imageConfig.threshold}
                                    onChange={(e) => {
                                      const nextCfg: ImageItemConfig = {
                                        ...selectedStamp.imageConfig!,
                                        threshold: Number(e.target.value),
                                      };
                                      handleRevectorizeImageStamp(
                                        selectedStamp.id,
                                        nextCfg,
                                        selectedStamp.widthMm || 70,
                                        selectedStamp.heightMm || 70
                                      );
                                    }}
                                    className="w-full accent-emerald-500 cursor-pointer"
                                  />
                                </div>
                              )}

                              <div>
                                <div className="flex justify-between text-[11px] mb-1">
                                  <span className="text-slate-400">
                                    Realce de Contraste da Foto:
                                  </span>
                                  <span className="font-mono font-bold text-emerald-400">
                                    {selectedStamp.imageConfig.contrast ?? 0}
                                  </span>
                                </div>
                                <input
                                  type="range"
                                  min={-60}
                                  max={100}
                                  step={5}
                                  value={
                                    selectedStamp.imageConfig.contrast ?? 0
                                  }
                                  onChange={(e) => {
                                    const nextCfg: ImageItemConfig = {
                                      ...selectedStamp.imageConfig!,
                                      contrast: Number(e.target.value),
                                    };
                                    handleRevectorizeImageStamp(
                                      selectedStamp.id,
                                      nextCfg,
                                      selectedStamp.widthMm || 70,
                                      selectedStamp.heightMm || 70
                                    );
                                  }}
                                  className="w-full accent-emerald-500 cursor-pointer"
                                />
                              </div>

                              <div>
                                <div className="flex justify-between text-[11px] mb-1">
                                  <span className="text-slate-400">
                                    Camadas de Sombra (Grafite):
                                  </span>
                                  <span className="font-mono font-bold text-emerald-400">
                                    {selectedStamp.imageConfig
                                      .shadingLayersCount ?? 4}{' '}
                                    camadas
                                  </span>
                                </div>
                                <input
                                  type="range"
                                  min={2}
                                  max={5}
                                  step={1}
                                  value={
                                    selectedStamp.imageConfig
                                      .shadingLayersCount ?? 4
                                  }
                                  onChange={(e) => {
                                    const nextCfg: ImageItemConfig = {
                                      ...selectedStamp.imageConfig!,
                                      shadingLayersCount: Number(
                                        e.target.value
                                      ),
                                    };
                                    handleRevectorizeImageStamp(
                                      selectedStamp.id,
                                      nextCfg,
                                      selectedStamp.widthMm || 70,
                                      selectedStamp.heightMm || 70
                                    );
                                  }}
                                  className="w-full accent-emerald-500 cursor-pointer"
                                />
                              </div>

                              <div>
                                <div className="flex justify-between text-[11px] mb-1">
                                  <span className="text-slate-400">
                                    Densidade / Passo do Lápis (mm):
                                  </span>
                                  <span className="font-mono font-bold text-emerald-400">
                                    {selectedStamp.imageConfig.lineSpacingMm.toFixed(
                                      2
                                    )}{' '}
                                    mm
                                  </span>
                                </div>
                                <input
                                  type="range"
                                  min={0.35}
                                  max={1.6}
                                  step={0.05}
                                  value={
                                    selectedStamp.imageConfig.lineSpacingMm
                                  }
                                  onChange={(e) => {
                                    const nextCfg: ImageItemConfig = {
                                      ...selectedStamp.imageConfig!,
                                      lineSpacingMm: Number(e.target.value),
                                    };
                                    handleRevectorizeImageStamp(
                                      selectedStamp.id,
                                      nextCfg,
                                      selectedStamp.widthMm || 70,
                                      selectedStamp.heightMm || 70
                                    );
                                  }}
                                  className="w-full accent-emerald-500 cursor-pointer"
                                />
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-slate-300">
                              <label className="flex items-center gap-1.5 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={
                                    selectedStamp.imageConfig
                                      .autoRemoveBackground ?? true
                                  }
                                  onChange={(e) => {
                                    const nextCfg: ImageItemConfig = {
                                      ...selectedStamp.imageConfig!,
                                      autoRemoveBackground: e.target.checked,
                                    };
                                    handleRevectorizeImageStamp(
                                      selectedStamp.id,
                                      nextCfg,
                                      selectedStamp.widthMm || 70,
                                      selectedStamp.heightMm || 70
                                    );
                                  }}
                                  className="accent-emerald-500"
                                />
                                <span>
                                  Limpar Fundo Cinza do Papel Automaticamente
                                </span>
                              </label>

                              <label className="flex items-center gap-1.5 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={selectedStamp.imageConfig.invert}
                                  onChange={(e) => {
                                    const nextCfg: ImageItemConfig = {
                                      ...selectedStamp.imageConfig!,
                                      invert: e.target.checked,
                                    };
                                    handleRevectorizeImageStamp(
                                      selectedStamp.id,
                                      nextCfg,
                                      selectedStamp.widthMm || 70,
                                      selectedStamp.heightMm || 70
                                    );
                                  }}
                                  className="accent-emerald-500"
                                />
                                <span>Inverter Claro / Escuro</span>
                              </label>
                            </div>
                          </>
                        ) : (
                          <div className="text-center py-4 space-y-2">
                            <p className="text-xs text-slate-400">
                              Envie qualquer foto, silhueta de avião, mandala ou SVG.
                            </p>
                            <button
                              type="button"
                              onClick={() => fileInputRef.current?.click()}
                              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow"
                            >
                              <Upload className="w-3.5 h-3.5" />
                              Escolher Imagem ou SVG no Computador
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {/* D) HUMAN HANDWRITING & CONNECTED CURSIVE ("hello" Apple style) STUDIO */}
                    {selectedStamp.kind === 'handwriting' && (
                      <div className="bg-slate-950/85 border border-pink-500/30 rounded-xl p-3 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-bold text-pink-300 flex items-center gap-1.5">
                            <PenTool className="w-3.5 h-3.5" />
                            Estúdio de Escrita Humana & Caligrafia Cursiva ("hello" Apple)
                          </span>
                          <span className="text-[10px] font-mono text-pink-400">
                            Suporte a Acentos, ç & Tremor Humano
                          </span>
                        </div>

                        {/* Quick Text Presets */}
                        <div className="flex flex-wrap gap-1.5">
                          {HANDWRITING_TEXT_PRESETS.map((pr, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => {
                                const base =
                                  selectedStamp.handwritingConfig || {
                                    fillStyle: 'single_stroke',
                                    fontSizeMm: 11,
                                    lineSpacingMult: 1.45,
                                    letterSpacingMm: 0,
                                    slantDeg: 4,
                                    connectCursiveLetters: true,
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
                                updateSelectedStamp({
                                  handwritingConfig: {
                                    ...base,
                                    text: pr.text,
                                    fontStyle: pr.style,
                                    humanPerfectionPct: pr.perfectionPct,
                                  },
                                });
                              }}
                              className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[11px] text-pink-200 transition"
                            >
                              {pr.label}
                            </button>
                          ))}
                        </div>

                        {/* Multi-line Text Input with accents and ç */}
                        <div>
                          <label className="block text-[11px] text-slate-400 mb-1">
                            Texto para Escrever (suporta múltiplas linhas, acentos á, é, ã, õ, ê e ç):
                          </label>
                          <textarea
                            rows={3}
                            value={
                              selectedStamp.handwritingConfig?.text ?? 'hello'
                            }
                            onChange={(e) => {
                              const nextText = e.target.value;
                              const base = selectedStamp.handwritingConfig!;
                              updateSelectedStamp({
                                label: `Escrita: ${nextText.split('\n')[0].slice(0, 18)}`,
                                handwritingConfig: {
                                  ...base,
                                  text: nextText,
                                },
                              });
                            }}
                            placeholder="Digite aqui seu texto com acentos, ç, frases ou hello..."
                            className="w-full bg-slate-900 border border-slate-700 focus:border-pink-500 rounded-lg p-2 text-xs text-white focus:outline-none"
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-[11px] text-slate-400 mb-1">
                              Fonte / Caligrafia
                            </label>
                            <select
                              value={
                                selectedStamp.handwritingConfig?.fontStyle ||
                                'cursive_connected_hello'
                              }
                              onChange={(e) =>
                                updateSelectedStamp({
                                  handwritingConfig: {
                                    ...selectedStamp.handwritingConfig!,
                                    fontStyle: e.target
                                      .value as HandwritingFontStyle,
                                  },
                                })
                              }
                              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white"
                            >
                              <option value="cursive_connected_hello">
                                ★ Cursiva Escolar Traço Único Contínuo (Sem tirar a caneta — Igual Caderno!)
                              </option>
                              <option value="school_script">
                                ★ Caligrafia Escolar Inclinada Traço Único (Palavra Contínua)
                              </option>
                              <option value="human_casual_hand">
                                ★ Manuscrita Humana Natural (Letra de Mão)
                              </option>
                              <option value="architect_clean">
                                Técnica / Arquiteto Limpa
                              </option>
                              <option value="calligraphy_bold">
                                Marcador Caligráfico Forte
                              </option>
                            </select>
                          </div>

                          <div>
                            <label className="block text-[11px] text-slate-400 mb-1">
                              Preenchimento da Caneta
                            </label>
                            <select
                              value={
                                selectedStamp.handwritingConfig?.fillStyle ||
                                'single_stroke'
                              }
                              onChange={(e) =>
                                updateSelectedStamp({
                                  handwritingConfig: {
                                    ...selectedStamp.handwritingConfig!,
                                    fillStyle: e.target
                                      .value as HandwritingFillStyle,
                                  },
                                })
                              }
                              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white"
                            >
                              <option value="single_stroke">
                                Traço Fino de Caneta (Rápido & Natural)
                              </option>
                              <option value="double_contour">
                                Duplo Contorno Caligráfico
                              </option>
                              <option value="concentric_ink">
                                Preenchimento Tinta Cheia (Espiral Contínua)
                              </option>
                              <option value="diagonal_shade">
                                Sombreado Diagonal 45°
                              </option>
                            </select>
                          </div>

                          <div>
                            <div className="flex justify-between text-[11px] mb-1">
                              <span className="text-slate-400">
                                Tamanho da Letra (mm):
                              </span>
                              <span className="font-mono font-bold text-pink-300">
                                {selectedStamp.handwritingConfig?.fontSizeMm ??
                                  11}{' '}
                                mm
                              </span>
                            </div>
                            <input
                              type="range"
                              min={3}
                              max={35}
                              step={0.5}
                              value={
                                selectedStamp.handwritingConfig?.fontSizeMm ??
                                11
                              }
                              onChange={(e) =>
                                updateSelectedStamp({
                                  handwritingConfig: {
                                    ...selectedStamp.handwritingConfig!,
                                    fontSizeMm: Number(e.target.value),
                                  },
                                })
                              }
                              className="w-full accent-pink-500 cursor-pointer"
                            />
                          </div>

                          <div>
                            <div className="flex justify-between text-[11px] mb-1">
                              <span className="text-slate-400">
                                Inclinação Caligráfica (°):
                              </span>
                              <span className="font-mono font-bold text-pink-300">
                                {selectedStamp.handwritingConfig?.slantDeg ?? 4}
                                °
                              </span>
                            </div>
                            <input
                              type="range"
                              min={-15}
                              max={25}
                              step={1}
                              value={
                                selectedStamp.handwritingConfig?.slantDeg ?? 4
                              }
                              onChange={(e) =>
                                updateSelectedStamp({
                                  handwritingConfig: {
                                    ...selectedStamp.handwritingConfig!,
                                    slantDeg: Number(e.target.value),
                                  },
                                })
                              }
                              className="w-full accent-pink-500 cursor-pointer"
                            />
                          </div>
                        </div>

                        {/* Human Perfection vs Organic Anomalies & Vibrations Box */}
                        <div className="bg-slate-900/90 border border-pink-500/25 rounded-xl p-2.5 space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-bold text-pink-300">
                              Perfeição vs. Imperfeições / Vibrações Humanas:
                            </span>
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-xs font-bold text-pink-400">
                                {selectedStamp.handwritingConfig
                                  ?.humanPerfectionPct ?? 84}
                                % Perfeita
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  updateSelectedStamp({
                                    handwritingConfig: {
                                      ...selectedStamp.handwritingConfig!,
                                      randomSeed: Math.floor(
                                        Math.random() * 9999
                                      ),
                                    },
                                  })
                                }
                                className="flex items-center gap-1 px-2 py-0.5 rounded bg-pink-500/20 hover:bg-pink-500/30 text-pink-200 border border-pink-500/30 text-[10px] font-semibold"
                                title="Gerar nova variação orgânica de mão humana"
                              >
                                <Dices className="w-3 h-3" />
                                Variar Mão
                              </button>
                            </div>
                          </div>

                          <input
                            type="range"
                            min={15}
                            max={100}
                            step={1}
                            value={
                              selectedStamp.handwritingConfig
                                ?.humanPerfectionPct ?? 84
                            }
                            onChange={(e) =>
                              updateSelectedStamp({
                                handwritingConfig: {
                                  ...selectedStamp.handwritingConfig!,
                                  humanPerfectionPct: Number(e.target.value),
                                },
                              })
                            }
                            className="w-full accent-pink-500 cursor-pointer"
                          />
                          <div className="flex justify-between text-[10px] text-slate-400">
                            <span>← Mais Humana (Tremor, Ondulação & Anomalias)</span>
                            <span>100% Perfeita ( Caligrafia Robótica ) →</span>
                          </div>

                          <div className="grid grid-cols-2 gap-2 pt-1">
                            <div>
                              <div className="flex justify-between text-[10px] text-slate-400">
                                <span>Vibração / Tremor da Mão:</span>
                                <span className="font-mono text-pink-300">
                                  {(
                                    selectedStamp.handwritingConfig
                                      ?.tremorAmplitudeMm ?? 0.09
                                  ).toFixed(2)}{' '}
                                  mm
                                </span>
                              </div>
                              <input
                                type="range"
                                min={0}
                                max={0.35}
                                step={0.01}
                                value={
                                  selectedStamp.handwritingConfig
                                    ?.tremorAmplitudeMm ?? 0.09
                                }
                                onChange={(e) =>
                                  updateSelectedStamp({
                                    handwritingConfig: {
                                      ...selectedStamp.handwritingConfig!,
                                      tremorAmplitudeMm: Number(e.target.value),
                                    },
                                  })
                                }
                                className="w-full accent-pink-500 cursor-pointer"
                              />
                            </div>

                            <div>
                              <div className="flex justify-between text-[10px] text-slate-400">
                                <span>Ondulação da Linha:</span>
                                <span className="font-mono text-pink-300">
                                  {(
                                    selectedStamp.handwritingConfig
                                      ?.baselineWaveMm ?? 0.35
                                  ).toFixed(2)}{' '}
                                  mm
                                </span>
                              </div>
                              <input
                                type="range"
                                min={0}
                                max={1.5}
                                step={0.05}
                                value={
                                  selectedStamp.handwritingConfig
                                    ?.baselineWaveMm ?? 0.35
                                }
                                onChange={(e) =>
                                  updateSelectedStamp({
                                    handwritingConfig: {
                                      ...selectedStamp.handwritingConfig!,
                                      baselineWaveMm: Number(e.target.value),
                                    },
                                  })
                                }
                                className="w-full accent-pink-500 cursor-pointer"
                              />
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-slate-300">
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={
                                selectedStamp.handwritingConfig
                                  ?.connectCursiveLetters ?? true
                              }
                              onChange={(e) =>
                                updateSelectedStamp({
                                  handwritingConfig: {
                                    ...selectedStamp.handwritingConfig!,
                                    connectCursiveLetters: e.target.checked,
                                  },
                                })
                              }
                              className="accent-pink-500"
                            />
                            <span>
                              Unir Letras Cursivas ("hello" emendado)
                            </span>
                          </label>

                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={
                                selectedStamp.handwritingConfig
                                  ?.underlineFlourish ?? true
                              }
                              onChange={(e) =>
                                updateSelectedStamp({
                                  handwritingConfig: {
                                    ...selectedStamp.handwritingConfig!,
                                    underlineFlourish: e.target.checked,
                                  },
                                })
                              }
                              className="accent-pink-500"
                            />
                            <span>Rúbrica / Sublinhado</span>
                          </label>

                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={
                                selectedStamp.handwritingConfig
                                  ?.notebookRuledLines ?? false
                              }
                              onChange={(e) =>
                                updateSelectedStamp({
                                  handwritingConfig: {
                                    ...selectedStamp.handwritingConfig!,
                                    notebookRuledLines: e.target.checked,
                                  },
                                })
                              }
                              className="accent-pink-500"
                            />
                            <span>Linhas de Caderno</span>
                          </label>
                        </div>

                        <div className="flex items-center gap-2 pt-1">
                          <span className="text-[11px] text-slate-400">
                            Moldura Decorativa:
                          </span>
                          <select
                            value={
                              selectedStamp.handwritingConfig?.frameStyle ||
                              'none'
                            }
                            onChange={(e) =>
                              updateSelectedStamp({
                                handwritingConfig: {
                                  ...selectedStamp.handwritingConfig!,
                                  frameStyle: e.target.value as any,
                                },
                              })
                            }
                            className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-xs text-white"
                          >
                            <option value="none">Sem Moldura</option>
                            <option value="rounded_box">
                              Cartão com Bordas Arredondadas
                            </option>
                            <option value="double_badge">
                              Brasão Duplo Clássico
                            </option>
                            <option value="ornate_corners">
                              Cantoneiras Imperiais
                            </option>
                          </select>
                        </div>
                      </div>
                    )}

                    {/* Position X, Y, Rotation + Quick Transform & Alignment Toolbar */}
                    <div className="space-y-2 pt-1">
                      <div className="grid grid-cols-4 gap-2">
                        <div>
                          <label className="block text-[11px] text-slate-400 mb-1">
                            Posição X (mm)
                          </label>
                          <input
                            type="number"
                            step="0.5"
                            disabled={selectedStamp.locked}
                            value={selectedStamp.xMm}
                            onChange={(e) =>
                              updateSelectedStamp({
                                xMm: Number(e.target.value),
                              })
                            }
                            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono text-white disabled:opacity-50"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-slate-400 mb-1">
                            Posição Y (mm)
                          </label>
                          <input
                            type="number"
                            step="0.5"
                            disabled={selectedStamp.locked}
                            value={selectedStamp.yMm}
                            onChange={(e) =>
                              updateSelectedStamp({
                                yMm: Number(e.target.value),
                              })
                            }
                            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono text-white disabled:opacity-50"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-slate-400 mb-1">
                            Rotação (°)
                          </label>
                          <input
                            type="number"
                            step="5"
                            disabled={selectedStamp.locked}
                            value={selectedStamp.rotationDeg}
                            onChange={(e) =>
                              updateSelectedStamp({
                                rotationDeg: Number(e.target.value),
                              })
                            }
                            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono text-white disabled:opacity-50"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-slate-400 mb-1">
                            Passadas Caneta
                          </label>
                          <select
                            value={selectedStamp.passesCount || 1}
                            onChange={(e) =>
                              updateSelectedStamp({
                                passesCount: Number(e.target.value),
                              })
                            }
                            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono text-white"
                          >
                            <option value={1}>1x (Normal)</option>
                            <option value={2}>2x (Tinta Forte)</option>
                            <option value={3}>3x (Extra Forte)</option>
                          </select>
                        </div>
                      </div>

                      {/* Quick Action Buttons: Mirror X, Mirror Y, Rotate 90°, Duplicate, Lock */}
                      <div className="flex flex-wrap items-center justify-between gap-1.5 bg-slate-950/80 border border-slate-800 rounded-lg px-2.5 py-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              updateSelectedStamp({
                                mirrorX: !selectedStamp.mirrorX,
                              })
                            }
                            className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium border transition ${
                              selectedStamp.mirrorX
                                ? 'bg-sky-500/20 border-sky-500 text-sky-300'
                                : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                            }`}
                            title="Espelhar Horizontalmente (Mirror X)"
                          >
                            <FlipHorizontal className="w-3 h-3" />
                            Espelhar X
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              updateSelectedStamp({
                                mirrorY: !selectedStamp.mirrorY,
                              })
                            }
                            className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium border transition ${
                              selectedStamp.mirrorY
                                ? 'bg-sky-500/20 border-sky-500 text-sky-300'
                                : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                            }`}
                            title="Espelhar Verticalmente (Mirror Y)"
                          >
                            <FlipVertical className="w-3 h-3" />
                            Espelhar Y
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              updateSelectedStamp({
                                rotationDeg:
                                  ((selectedStamp.rotationDeg || 0) + 90) % 360,
                              })
                            }
                            className="px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[11px] text-slate-300"
                            title="Girar +90 graus"
                          >
                            Girar 90°
                          </button>

                          <button
                            type="button"
                            onClick={handleDuplicateSelectedPiece}
                            className="flex items-center gap-1 px-2 py-1 rounded bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 text-[11px] text-indigo-300 font-semibold"
                            title="Clonar / Duplicar esta peça na mesa"
                          >
                            <Copy className="w-3 h-3" />
                            Duplicar Peça
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            updateSelectedStamp({
                              locked: !selectedStamp.locked,
                            })
                          }
                          className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold border transition ${
                            selectedStamp.locked
                              ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                              : 'bg-slate-900 border-slate-800 text-slate-400'
                          }`}
                          title="Travar posição da peça na mesa para evitar movimento acidental"
                        >
                          {selectedStamp.locked ? (
                            <>
                              <Lock className="w-3 h-3" />
                              Travada
                            </>
                          ) : (
                            <>
                              <Unlock className="w-3 h-3" />
                              Livre
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Mini Visualizador Interativo da Placa (Bambu Lab A1 256x256mm) - uses fast 60 FPS livePreviewSegments */}
                    <MiniPlateMap
                      stamps={stamps}
                      selectedStampId={selectedStamp.id}
                      config={config}
                      segments={livePreviewSegments}
                      onMoveSelectedStamp={(newX, newY) => {
                        if (!selectedStamp.locked) {
                          updateSelectedStamp({ xMm: newX, yMm: newY });
                        }
                      }}
                      onSelectStamp={(id) => setSelectedStampId(id)}
                    />
                  </>
                )}

                {/* Multi-Piece List on Sheet */}
                <div className="pt-2 border-t border-slate-800 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="text-xs font-semibold text-slate-300">
                      Peças na Mesa ({stamps.filter((s) => s.enabled).length}{' '}
                      ativas)
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const last = stamps[stamps.length - 1];
                          const nextId = String(Date.now());
                          const added: StampInstance = {
                            id: nextId,
                            kind: 'stamp',
                            label: `Carimbo #${stamps.length + 1}`,
                            xMm: last
                              ? Number((last.xMm + 35).toFixed(1))
                              : 50,
                            yMm: last ? last.yMm : 50,
                            rotationDeg: 0,
                            dezenaDia: last ? last.dezenaDia : '0',
                            unidadeDia: last ? last.unidadeDia : '7',
                            mes: last ? last.mes : 'OUT.',
                            ano: last ? last.ano : '2026',
                            enabled: true,
                          };
                          setStamps((prev) => [...prev, added]);
                          setSelectedStampId(nextId);
                        }}
                        className="flex items-center gap-1 px-2 py-1 rounded bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-500/30 text-[11px] font-semibold"
                      >
                        <Plus className="w-3 h-3" />
                        + Carimbo
                      </button>

                      <button
                        type="button"
                        onClick={() => handleAddMandalaPiece('sacred_lotus')}
                        className="flex items-center gap-1 px-2 py-1 rounded bg-amber-600/20 hover:bg-amber-600/30 text-amber-300 border border-amber-500/30 text-[11px] font-semibold"
                        title="Adicionar uma Mandala Vetorial na mesa"
                      >
                        <Flower2 className="w-3 h-3" />
                        + Mandala
                      </button>

                      <button
                        type="button"
                        onClick={() => handleLoadRealisticRoseSample(false)}
                        className="flex items-center gap-1 px-2 py-1 rounded bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 border border-rose-500/30 text-[11px] font-semibold"
                        title="Adicionar a Rosa Realista Sombreada a Lápis na mesa"
                      >
                        <Sparkles className="w-3 h-3" />
                        + Rosa Realista
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          handleLoadBuiltinSilhouette('airplane_jet', false)
                        }
                        className="flex items-center gap-1 px-2 py-1 rounded bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/30 text-[11px] font-semibold"
                        title="Adicionar Silhueta (Avião / Imagem / SVG) como peça de plotagem"
                      >
                        <Plane className="w-3 h-3" />
                        + Silhueta/Img
                      </button>

                      <button
                        type="button"
                        onClick={handleAddHandwritingPiece}
                        className="flex items-center gap-1 px-2 py-1 rounded bg-pink-600/20 hover:bg-pink-600/30 text-pink-300 border border-pink-500/30 text-[11px] font-semibold"
                        title="Adicionar Escrita Humana ou Caligrafia Cursiva ('hello' Apple) com acentos e ç"
                      >
                        <PenTool className="w-3 h-3" />
                        + Escrita Humana
                      </button>

                      <button
                        type="button"
                        onClick={handleImportAll12Vistos}
                        className="flex items-center gap-1 px-2 py-1 rounded bg-sky-600/20 hover:bg-sky-600/30 text-sky-300 border border-sky-500/30 text-[11px] font-semibold"
                        title="Importar todos os 12 vistos catalogados com suas posições na folha"
                      >
                        <Layers className="w-3 h-3" />
                        Lote 12 Vistos
                      </button>
                    </div>
                  </div>

                  <div className="max-h-36 overflow-y-auto space-y-1 pr-1">
                    {stamps.map((st, idx) => {
                      const k = st.kind || 'stamp';
                      const itemTitle =
                        k === 'mandala'
                          ? st.label || 'Mandala Vetorial'
                          : k === 'image'
                            ? st.label ||
                              `Imagem (${st.imageConfig?.fileName || ''})`
                            : k === 'handwriting'
                              ? st.label ||
                                `Escrita: ${(st.handwritingConfig?.text || 'hello').slice(0, 16)}`
                              : `${st.dezenaDia}${st.unidadeDia} ${st.mes} ${st.ano}`;
                      return (
                        <div
                          key={st.id}
                          onClick={() => setSelectedStampId(st.id)}
                          className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer transition ${
                            selectedStamp?.id === st.id
                              ? 'bg-indigo-950/60 border-indigo-500 text-white'
                              : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={st.enabled}
                              onChange={(e) => {
                                e.stopPropagation();
                                setStamps((prev) =>
                                  prev.map((item) =>
                                    item.id === st.id
                                      ? { ...item, enabled: e.target.checked }
                                      : item
                                  )
                                );
                              }}
                              className="accent-indigo-500"
                            />
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                                k === 'mandala'
                                  ? 'bg-amber-500/20 text-amber-300'
                                  : k === 'image'
                                    ? 'bg-emerald-500/20 text-emerald-300'
                                    : k === 'handwriting'
                                      ? 'bg-pink-500/20 text-pink-300'
                                      : 'bg-indigo-500/20 text-indigo-300'
                              }`}
                            >
                              {k === 'mandala'
                                ? 'Mandala'
                                : k === 'image'
                                  ? 'Silhueta/Img'
                                  : k === 'handwriting'
                                    ? 'Escrita'
                                    : 'Carimbo'}
                            </span>
                            <span className="font-mono font-semibold truncate max-w-[160px]">
                              #{idx + 1} • {itemTitle}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[11px] text-slate-400">
                              ({st.xMm}, {st.yMm} mm)
                            </span>
                            {stamps.length > 1 && (
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setStamps((prev) =>
                                    prev.filter((item) => item.id !== st.id)
                                  );
                                }}
                                className="text-slate-500 hover:text-red-400"
                                title="Remover peça"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </section>

              {/* 2. Vector & Scanline Hatch Parameters */}
              <section className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-indigo-400">
                    2. Escrita em Contorno Contínuo, Parede das Letras & Efeito Carimbo
                  </h2>
                  <span className="text-[10px] font-mono text-emerald-400">
                    Bolinhas -OH/-NH2 100% Sólidas
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Modo de Escrita e Preenchimento das Letras
                    </label>
                    <select
                      value={config.hatchMode}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          hatchMode: e.target.value as HatchMode,
                        }))
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                    >
                      <option value="contorno_concentrico_continuo">
                        ★ Contorno Concêntrico Contínuo (Letra a Letra sem levantar)
                      </option>
                      <option value="contorno_mais_hatch">
                        Contorno + Hatch 45° (Golden Clássico)
                      </option>
                      <option value="apenas_contorno">
                        Apenas Contorno Externo/Interno Fino
                      </option>
                      <option value="apenas_hatch">Apenas Hatch</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Molécula de Serotonina (Terminais Espiral Sólida)
                    </label>
                    <select
                      value={config.moleculePassMode}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          moleculePassMode: e.target.value as MoleculePassMode,
                        }))
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                    >
                      <option value="single">
                        Passada Simples + Bolinhas Espiral Sólida
                      </option>
                      <option value="double">
                        Passada Dupla (Offset 0.25 mm)
                      </option>
                    </select>
                  </div>
                </div>

                {/* Letter Wall Thinning Slider (Afinar parede das letras) */}
                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300 font-medium">
                      Afinar Parede das Letras (Compensação da Ponta da Caneta):
                    </span>
                    <span className="font-mono font-bold text-sky-400">
                      -{(config.letterThinningMm ?? 0.11).toFixed(2)} mm
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min="0.00"
                      max="0.24"
                      step="0.01"
                      value={config.letterThinningMm ?? 0.11}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          letterThinningMm: Number(e.target.value),
                        }))
                      }
                      className="flex-1 accent-sky-500 cursor-pointer"
                    />
                    <input
                      type="number"
                      step="0.01"
                      min="0.00"
                      max="0.25"
                      value={config.letterThinningMm ?? 0.11}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          letterThinningMm: Number(e.target.value),
                        }))
                      }
                      className="w-18 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-xs font-mono text-white text-right"
                    />
                  </div>
                  <p className="text-[10px] text-slate-400">
                    Recua a parede externa/interna da fonte para dentro para que a espessura da tinta da caneta não deixe as letras grossas.
                  </p>
                </div>

                {/* Organic Rubber Stamp Z-Distance / Pressure Effect */}
                <div className="bg-slate-950/70 border border-amber-500/30 rounded-xl p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-2 text-xs font-semibold text-amber-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={config.stampEffectEnabled ?? true}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            stampEffectEnabled: e.target.checked,
                          }))
                        }
                        className="accent-amber-500 w-4 h-4"
                      />
                      <span>
                        Sensação Real de Carimbo por Distância/Pressão Z (Sem levantar a caneta!)
                      </span>
                    </label>
                    <span className="font-mono text-xs font-bold text-amber-400">
                      +{(config.stampZVariationMm ?? 0.18).toFixed(2)} mm
                    </span>
                  </div>

                  {(config.stampEffectEnabled ?? true) && (
                    <div className="space-y-1 pt-1">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-slate-400">
                          Intensidade da Variação de Distância Z:
                        </span>
                        <input
                          type="range"
                          min="0.02"
                          max="0.50"
                          step="0.02"
                          value={config.stampZVariationMm ?? 0.18}
                          onChange={(e) =>
                            setConfig((prev) => ({
                              ...prev,
                              stampZVariationMm: Number(e.target.value),
                            }))
                          }
                          className="flex-1 accent-amber-500 cursor-pointer"
                        />
                        <input
                          type="number"
                          step="0.02"
                          min="0.00"
                          max="0.80"
                          value={config.stampZVariationMm ?? 0.18}
                          onChange={(e) =>
                            setConfig((prev) => ({
                              ...prev,
                              stampZVariationMm: Number(e.target.value),
                            }))
                          }
                          className="w-18 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-xs font-mono text-white text-right"
                        />
                      </div>
                      <p className="text-[10px] text-slate-400">
                        Modula suavemente a distância <code>G1 X.. Y.. Z..</code> durante o risco contínuo para que a ponta da caneta apoie com menos pressão em zonas orgânicas, criando falhas naturais de carimbo por distância sem levantar do papel.
                      </p>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Passo entre Contornos (mm)
                    </label>
                    <input
                      type="number"
                      step="0.02"
                      min="0.10"
                      max="1.0"
                      value={config.hatchSpacingMm}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          hatchSpacingMm: Math.max(0.08, Number(e.target.value)),
                        }))
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Ângulo Hatch (°)
                    </label>
                    <input
                      type="number"
                      step="5"
                      value={config.hatchAngleDeg}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          hatchAngleDeg: Number(e.target.value),
                        }))
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Tol. Bézier (mm)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      max="0.04"
                      value={config.bezierToleranceMm}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          bezierToleranceMm: Math.min(
                            0.04,
                            Math.max(0.01, Number(e.target.value))
                          ),
                        }))
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-white"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1 text-xs text-slate-300">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.optimizeNearestNeighbor}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          optimizeNearestNeighbor: e.target.checked,
                        }))
                      }
                      className="accent-indigo-500"
                    />
                    <span>
                      Otimizar percurso <strong>Nearest-Neighbor</strong> (inversão de polilinhas abertas)
                    </span>
                  </label>
                  <span className="text-[11px] font-mono text-emerald-400">
                    Furos: Even-Odd
                  </span>
                </div>
              </section>

              {/* 3. Plotter Machine & Sheet Configuration */}
              <section className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
                <h2 className="text-xs font-bold uppercase tracking-wider text-indigo-400">
                  3. Máquina Plotter, Mesa & Offsets da Caneta
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Preset de Máquina Plotter
                    </label>
                    <select
                      value={config.presetId}
                      onChange={(e) => handleApplyMachinePreset(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                    >
                      {spec.presets_maquinas_plotter.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.nome}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Tamanho da Mesa / Papel
                    </label>
                    <select
                      value={`${config.bedWidthMm}x${config.bedHeightMm}`}
                      onChange={(e) => {
                        const [w, h] = e.target.value.split('x').map(Number);
                        if (w && h) {
                          setConfig((prev) => ({
                            ...prev,
                            bedWidthMm: w,
                            bedHeightMm: h,
                          }));
                        }
                      }}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                    >
                      {PAPER_PRESETS.map((pp) => (
                        <option key={pp.id} value={pp.id}>
                          {pp.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Homing Sequence Control for Bambu Lab A1 */}
                <div className="bg-slate-950/80 border border-sky-500/30 rounded-xl p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex items-center gap-2 text-xs font-semibold text-sky-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={config.autoHomeBeforePlot}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            autoHomeBeforePlot: e.target.checked,
                          }))
                        }
                        className="accent-sky-500 w-4 h-4"
                      />
                      <span>
                        Sistema Oficial de Início & Homing da <strong>Bambu Lab A1</strong> (<code>date: 20260513</code>)
                      </span>
                    </label>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                      Bico & Mesa 0°C (Plotter 2D)
                    </span>
                  </div>

                  {config.autoHomeBeforePlot && (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            setConfig((prev) => ({
                              ...prev,
                              homeMode: 'BAMBU_A1_SAFE_QUICK',
                            }))
                          }
                          className={`px-2.5 py-2 rounded-lg border text-left text-[11px] transition sm:col-span-2 ${
                            config.homeMode === 'BAMBU_A1_SAFE_QUICK'
                              ? 'bg-emerald-500/20 border-emerald-500 text-white font-semibold shadow'
                              : 'bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700'
                          }`}
                        >
                          <div className="font-mono text-emerald-300 flex items-center justify-between">
                            <span>★ SAFE QUICK HOMING A1 (Recomendado — 7 Passos)</span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300">
                              Padrão A1
                            </span>
                          </div>
                          <div className="text-[10px] opacity-85 mt-0.5">
                            1. Sobe Z (+5mm) → 2. G28 X → 3. G28 Y → 4. Centro (X128 Y128) → 5. Traseira (Y250) → 6. Detecção Original Z A1 (G28 Z P0 + G39.4) → 7. Sobe Z (+5mm / Z Safe)
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setConfig((prev) => ({
                              ...prev,
                              homeMode: 'BAMBU_A1_NATIVE_PLOTTER',
                            }))
                          }
                          className={`px-2.5 py-2 rounded-lg border text-left text-[11px] transition ${
                            config.homeMode === 'BAMBU_A1_NATIVE_PLOTTER'
                              ? 'bg-sky-500/20 border-sky-500 text-white font-semibold shadow'
                              : 'bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700'
                          }`}
                        >
                          <div className="font-mono text-sky-300">
                            2. A1 Oficial Start (20260513)
                          </div>
                          <div className="text-[10px] opacity-85 mt-0.5">
                            Avoid Endstop G380 + Cog Noise M982.2 + Homing A1 + Detect Plate G39.4
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setConfig((prev) => ({
                              ...prev,
                              homeMode: 'BAMBU_A1_FULL_RAW',
                            }))
                          }
                          className={`px-2.5 py-2 rounded-lg border text-left text-[11px] transition ${
                            config.homeMode === 'BAMBU_A1_FULL_RAW'
                              ? 'bg-sky-500/20 border-sky-500 text-white font-semibold shadow'
                              : 'bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700'
                          }`}
                        >
                          <div className="font-mono text-indigo-300">
                            3. A1 Completo + Mech Mode + G29 ABL
                          </div>
                          <div className="text-[10px] opacity-85 mt-0.5">
                            Inclui teste de ressonância M970.3/M974 e nivelamento G29 A1 na área do carimbo
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setConfig((prev) => ({ ...prev, homeMode: 'G28_SAFE_Z' }))
                          }
                          className={`px-2.5 py-1.5 rounded-lg border text-left text-[11px] transition ${
                            config.homeMode === 'G28_SAFE_Z'
                              ? 'bg-sky-500/20 border-sky-500 text-white font-semibold'
                              : 'bg-slate-900 border-slate-800 text-slate-400'
                          }`}
                        >
                          <div className="font-mono text-emerald-300">
                            4. Homing Genérico (G0 Z{config.zSafeTravelMm} → G28 X Y → G28 Z)
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setConfig((prev) => ({ ...prev, homeMode: 'G28_XY_ONLY' }))
                          }
                          className={`px-2.5 py-1.5 rounded-lg border text-left text-[11px] transition ${
                            config.homeMode === 'G28_XY_ONLY'
                              ? 'bg-sky-500/20 border-sky-500 text-white font-semibold'
                              : 'bg-slate-900 border-slate-800 text-slate-400'
                          }`}
                        >
                          <div className="font-mono text-amber-300">
                            5. Homing Apenas X/Y (Mantém Zero Z da Caneta)
                          </div>
                        </button>
                      </div>

                      {(config.homeMode === 'BAMBU_A1_SAFE_QUICK' ||
                        config.homeMode === 'BAMBU_A1_NATIVE_PLOTTER' ||
                        config.homeMode === 'BAMBU_A1_FULL_RAW') && (
                        <div className="flex flex-wrap items-center gap-4 pt-1.5 border-t border-slate-800/80 text-[11px] text-slate-300">
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={config.playBambuStartSound}
                              onChange={(e) =>
                                setConfig((prev) => ({
                                  ...prev,
                                  playBambuStartSound: e.target.checked,
                                }))
                              }
                              className="accent-sky-500"
                            />
                            <span>Tocar melodia de início da A1 (<code>M1006</code>)</span>
                          </label>

                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={config.bambuTexturedPeiOffset}
                              onChange={(e) =>
                                setConfig((prev) => ({
                                  ...prev,
                                  bambuTexturedPeiOffset: e.target.checked,
                                }))
                              }
                              className="accent-sky-500"
                            />
                            <span>Compensação Textured PEI Plate (<code>G29.1 Z-0.02</code>)</span>
                          </label>
                        </div>
                      )}
                    </>
                  )}
                </div>

                {config.penMode === 'z_axis' ? (
                  <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                        Controle de Altura Variável da Caneta (Eixo Z — Passo 0.05 mm)
                      </span>
                      <span className="text-[10px] font-mono text-slate-400">
                        Δ Curso: {(config.zPenUpMm - config.zPenDownMm).toFixed(2)} mm
                      </span>
                    </div>

                    {/* Z Caneta Papel (Riscando) */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-300 font-medium">
                          1. Altura da Caneta Riscando no Papel (<code>G1 Z</code>):
                        </span>
                        <span className="font-mono font-bold text-emerald-400">
                          {config.zPenDownMm.toFixed(2)} mm
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setConfig((prev) => ({
                              ...prev,
                              zPenDownMm: Number((prev.zPenDownMm - 0.1).toFixed(2)),
                            }))
                          }
                          className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs font-mono text-slate-200 border border-slate-700"
                          title="Baixar caneta -0.10 mm (mais pressão)"
                        >
                          -0.10
                        </button>
                        <input
                          type="range"
                          min="-3.0"
                          max="15.0"
                          step="0.05"
                          value={config.zPenDownMm}
                          onChange={(e) =>
                            setConfig((prev) => ({
                              ...prev,
                              zPenDownMm: Number(e.target.value),
                            }))
                          }
                          className="flex-1 accent-emerald-500 cursor-pointer"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setConfig((prev) => ({
                              ...prev,
                              zPenDownMm: Number((prev.zPenDownMm + 0.1).toFixed(2)),
                            }))
                          }
                          className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs font-mono text-slate-200 border border-slate-700"
                          title="Subir caneta +0.10 mm (menos pressão / caderno alto)"
                        >
                          +0.10
                        </button>
                        <input
                          type="number"
                          step="0.05"
                          value={config.zPenDownMm}
                          onChange={(e) =>
                            setConfig((prev) => ({
                              ...prev,
                              zPenDownMm: Number(e.target.value),
                            }))
                          }
                          className="w-20 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-xs font-mono text-white text-right"
                        />
                      </div>
                    </div>

                    {/* Z Caneta Levantada entre Traços */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-300 font-medium">
                          2. Altura da Caneta Levantada entre Letras (<code>G0 Z</code>):
                        </span>
                        <span className="font-mono font-bold text-sky-400">
                          {config.zPenUpMm.toFixed(2)} mm
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="range"
                          min="0.5"
                          max="25.0"
                          step="0.25"
                          value={config.zPenUpMm}
                          onChange={(e) =>
                            setConfig((prev) => ({
                              ...prev,
                              zPenUpMm: Number(e.target.value),
                            }))
                          }
                          className="flex-1 accent-sky-500 cursor-pointer"
                        />
                        <input
                          type="number"
                          step="0.25"
                          value={config.zPenUpMm}
                          onChange={(e) =>
                            setConfig((prev) => ({
                              ...prev,
                              zPenUpMm: Number(e.target.value),
                            }))
                          }
                          className="w-20 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-xs font-mono text-white text-right"
                        />
                      </div>
                    </div>

                    {/* Z Viagem Segura Inicial/Final e Homing */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-300 font-medium">
                          3. Altura de Viagem Segura / Homing (<code>Z Safe</code>):
                        </span>
                        <span className="font-mono font-bold text-amber-400">
                          {config.zSafeTravelMm.toFixed(2)} mm
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="range"
                          min="2.0"
                          max="40.0"
                          step="0.5"
                          value={config.zSafeTravelMm}
                          onChange={(e) =>
                            setConfig((prev) => ({
                              ...prev,
                              zSafeTravelMm: Number(e.target.value),
                            }))
                          }
                          className="flex-1 accent-amber-500 cursor-pointer"
                        />
                        <input
                          type="number"
                          step="0.5"
                          value={config.zSafeTravelMm}
                          onChange={(e) =>
                            setConfig((prev) => ({
                              ...prev,
                              zSafeTravelMm: Number(e.target.value),
                            }))
                          }
                          className="w-20 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-xs font-mono text-white text-right"
                        />
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        Comando Servo Up
                      </label>
                      <input
                        type="text"
                        value={config.servoCmdUp}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            servoCmdUp: e.target.value,
                          }))
                        }
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        Comando Servo Down
                      </label>
                      <input
                        type="text"
                        value={config.servoCmdDown}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            servoCmdDown: e.target.value,
                          }))
                        }
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        Pausa Dwell (ms)
                      </label>
                      <input
                        type="number"
                        step="10"
                        value={config.dwellMs}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            dwellMs: Number(e.target.value),
                          }))
                        }
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-white"
                      />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Vel. Desenho (mm/min)
                    </label>
                    <input
                      type="number"
                      step="100"
                      value={config.feedrateDrawMmMin}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          feedrateDrawMmMin: Number(e.target.value),
                        }))
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Vel. Viagem (mm/min)
                    </label>
                    <input
                      type="number"
                      step="100"
                      value={config.feedrateTravelMmMin}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          feedrateTravelMmMin: Number(e.target.value),
                        }))
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Offset Caneta X/Y (mm)
                    </label>
                    <div className="flex gap-1">
                      <input
                        type="number"
                        step="0.5"
                        value={config.penOffsetXMm}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            penOffsetXMm: Number(e.target.value),
                          }))
                        }
                        placeholder="X"
                        className="w-1/2 bg-slate-950 border border-slate-700 rounded-lg px-1.5 py-1.5 text-xs font-mono text-white"
                      />
                      <input
                        type="number"
                        step="0.5"
                        value={config.penOffsetYMm}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            penOffsetYMm: Number(e.target.value),
                          }))
                        }
                        placeholder="Y"
                        className="w-1/2 bg-slate-950 border border-slate-700 rounded-lg px-1.5 py-1.5 text-xs font-mono text-white"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Escala Global (%)
                    </label>
                    <input
                      type="number"
                      step="5"
                      min="25"
                      max="300"
                      value={config.globalScalePct}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          globalScalePct: Number(e.target.value),
                        }))
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono text-white"
                    />
                  </div>
                </div>

                {/* Pen Tip Diameter, Ink Color & Snap-to-Grid Controls */}
                <div className="grid grid-cols-3 gap-2.5 pt-1 border-t border-slate-800/70">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Ponta da Caneta (mm)
                    </label>
                    <select
                      value={config.penTipDiameterMm ?? 0.25}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          penTipDiameterMm: Number(e.target.value),
                        }))
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono text-white"
                    >
                      <option value={0.15}>0.15 mm (Nanquim Fina)</option>
                      <option value={0.25}>0.25 mm (Esferográfica)</option>
                      <option value={0.4}>0.40 mm (Gel / Roller)</option>
                      <option value={0.7}>0.70 mm (Marcador)</option>
                      <option value={1.0}>1.00 mm (Pincel)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Cor da Tinta no Simulador
                    </label>
                    <select
                      value={config.penInkColorHex || '#38bdf8'}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          penInkColorHex: e.target.value,
                        }))
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white"
                    >
                      <option value="#38bdf8">Azul Ciano (Padrão)</option>
                      <option value="#3b82f6">Azul Caneta BIC</option>
                      <option value="#f43f5e">Vermelho Professora</option>
                      <option value="#10b981">Verde Esmeralda</option>
                      <option value="#a855f7">Roxo Violeta</option>
                      <option value="#f59e0b">Dourado / Âmbar</option>
                      <option value="#f8fafc">Preto / Branco Puro</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Imã da Grade (Snap)
                    </label>
                    <select
                      value={config.snapToGridMm ?? 0.5}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          snapToGridMm: Number(e.target.value),
                        }))
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono text-white"
                    >
                      <option value={0.1}>0.1 mm (Livre)</option>
                      <option value={0.5}>0.5 mm (Suave)</option>
                      <option value={1.0}>1.0 mm (Milímetro)</option>
                      <option value={5.0}>5.0 mm (Grade 5mm)</option>
                    </select>
                  </div>
                </div>
              </section>

              {/* 4. Export & Direct Send Buttons */}
              <section className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-indigo-400">
                    4. Gerar G-Code Final, Renomear & Enviar p/ Bambu Lab A1
                  </h2>
                  <span className="text-[11px] font-mono text-sky-400">
                    Wi-Fi LAN / .gcode.3mf / USB
                  </span>
                </div>

                {/* Modify-First -> Generate-GCode-After Bar */}
                <div
                  className={`rounded-xl p-3 border transition space-y-2 ${
                    isGcodeDirty
                      ? 'bg-amber-500/15 border-amber-500/50'
                      : 'bg-emerald-500/10 border-emerald-500/30'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Zap
                        className={`w-4 h-4 ${
                          isGcodeDirty ? 'text-amber-400' : 'text-emerald-400'
                        }`}
                      />
                      <div>
                        <div className="text-xs font-bold text-white">
                          {isGcodeDirty
                            ? 'Modificações prontas no visualizador!'
                            : 'Código G-Code 100% atualizado com a mesa'}
                        </div>
                        <div className="text-[10px] text-slate-300">
                          Para não travar ao arrastar as peças, o G-Code pesado só é gerado quando você finalizar os ajustes.
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleCommitAndGenerateGcode}
                      className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold shadow transition ${
                        isGcodeDirty
                          ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 animate-pulse'
                          : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                      }`}
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      {isGcodeDirty
                        ? 'Gerar / Atualizar G-Code Agora'
                        : 'Recalcular G-Code'}
                    </button>
                  </div>

                  <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer pt-1 border-t border-slate-800/60">
                    <input
                      type="checkbox"
                      checked={config.autoGenerateGcode ?? false}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          autoGenerateGcode: e.target.checked,
                        }))
                      }
                      className="accent-indigo-500"
                    />
                    <span>
                      Gerar G-Code automaticamente após cada movimento (desmarque para máxima velocidade)
                    </span>
                  </label>
                </div>

                {/* Custom Filename Input Box */}
                <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-semibold text-slate-300">
                      Nome do Arquivo para Salvar / Enviar para a A1:
                    </label>
                    {customFileName && (
                      <button
                        type="button"
                        onClick={() => setCustomFileName('')}
                        className="text-[10px] text-indigo-400 hover:text-indigo-300 underline"
                      >
                        Restaurar nome automático
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={customFileName}
                      onChange={(e) => setCustomFileName(e.target.value)}
                      placeholder={defaultFileBaseName}
                      className="flex-1 bg-slate-900 border border-slate-700 focus:border-indigo-500 rounded-lg px-3 py-1.5 text-xs font-mono text-white focus:outline-none"
                    />
                    <span className="text-[11px] font-mono text-slate-400 bg-slate-900 border border-slate-800 px-2.5 py-1.5 rounded-lg shrink-0">
                      .gcode / .gcode.3mf
                    </span>
                  </div>
                  <div className="text-[10px] font-mono text-emerald-400">
                    Arquivo final: <strong>{effectiveFileBaseName}.gcode</strong> |{' '}
                    <strong>{effectiveFileBaseName}.gcode.3mf</strong>
                  </div>
                </div>

                {/* Primary Direct Send + Native Bambu .gcode.3mf Row */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    onClick={() => {
                      handleCommitAndGenerateGcode();
                      setIsDirectSendOpen(true);
                    }}
                    className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold shadow-lg transition"
                  >
                    <Send className="w-4 h-4" />
                    Enviar Direto p/ Impressora
                  </button>

                  <button
                    onClick={async () => {
                      const latest = handleCommitAndGenerateGcode() || result;
                      if (!latest) return;
                      const blob = await buildBambuGcode3mf(
                        latest.gcode,
                        latest.segments,
                        effectiveFileBaseName,
                        latest.stats.estimatedTimeSec
                      );
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `${effectiveFileBaseName}.gcode.3mf`;
                      document.body.appendChild(a);
                      a.click();
                      document.body.removeChild(a);
                      URL.revokeObjectURL(url);
                    }}
                    className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/40 text-xs font-semibold transition"
                    title="Gera o container .gcode.3mf nativo da Bambu Lab A1 com miniatura e MD5"
                  >
                    <Package className="w-4 h-4" />
                    Baixar .gcode.3mf (Bambu A1)
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    onClick={() => {
                      const latest = handleCommitAndGenerateGcode() || result;
                      if (!latest) return;
                      downloadFile(
                        latest.gcode,
                        `${effectiveFileBaseName}.gcode`,
                        'text/plain;charset=utf-8'
                      );
                    }}
                    className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-md transition"
                  >
                    <FileCode className="w-4 h-4" />
                    Baixar .gcode
                  </button>

                  <button
                    onClick={() => {
                      const latest = handleCommitAndGenerateGcode() || result;
                      if (!latest) return;
                      downloadFile(
                        latest.dryRunGcode,
                        `dry_run_${effectiveFileBaseName}.gcode`,
                        'text/plain;charset=utf-8'
                      );
                    }}
                    className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg bg-amber-600/20 hover:bg-amber-600/30 text-amber-300 border border-amber-500/40 text-xs font-semibold transition"
                    title="Percorre a caixa externa com a caneta levantada para testar alinhamento no papel"
                  >
                    <Frame className="w-4 h-4" />
                    Dry Run (.gcode)
                  </button>

                  <button
                    onClick={() => {
                      const latest = handleCommitAndGenerateGcode() || result;
                      if (!latest) return;
                      downloadFile(
                        latest.svg,
                        `${effectiveFileBaseName}_1to1.svg`,
                        'image/svg+xml;charset=utf-8'
                      );
                    }}
                    className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/40 text-xs font-semibold transition"
                  >
                    <FileImage className="w-4 h-4" />
                    Baixar .svg (1:1)
                  </button>
                </div>
              </section>
            </div>

            {/* RIGHT COLUMN: Interactive Simulator + Stats + G-Code Viewer (7 cols on lg) */}
            <div className="lg:col-span-7 space-y-4">
              {/* Interactive 2D Plotter Canvas (uses 60 FPS livePreviewSegments and supports direct piece dragging) */}
              <PlotterCanvas
                segments={livePreviewSegments}
                stamps={stamps}
                selectedStampId={selectedStamp?.id || ''}
                config={config}
                showTravelG0={showTravelG0}
                onToggleTravelG0={() => setShowTravelG0((v) => !v)}
                onMoveStamp={(stampId, newX, newY) => {
                  setStamps((prev) =>
                    prev.map((s) =>
                      s.id === stampId ? { ...s, xMm: newX, yMm: newY } : s
                    )
                  );
                }}
                onSelectStamp={(stampId) => setSelectedStampId(stampId)}
              />

              {/* Telemetry & Golden Validation Stats Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-3">
                  <span className="text-[11px] text-slate-400 block">
                    Distância de Desenho (G1)
                  </span>
                  <span className="text-lg font-bold font-mono text-sky-400">
                    {result.stats.drawDistanceMm.toFixed(1)} mm
                  </span>
                  <span className="text-[11px] text-slate-500 block">
                    {result.stats.totalStrokes} traços contínuos
                  </span>
                </div>

                <div className="bg-slate-900 border border-slate-800 rounded-xl p-3">
                  <span className="text-[11px] text-slate-400 block">
                    Viagem no Ar (G0)
                  </span>
                  <span className="text-lg font-bold font-mono text-orange-400">
                    {result.stats.travelDistanceMm.toFixed(1)} mm
                  </span>
                  <span className="text-[11px] text-slate-500 block">
                    {result.stats.penLifts} levantamentos Z
                  </span>
                </div>

                <div className="bg-slate-900 border border-slate-800 rounded-xl p-3">
                  <span className="text-[11px] text-slate-400 block">
                    Bounding Box Plotter
                  </span>
                  <span className="text-sm font-bold font-mono text-emerald-400">
                    {result.stats.bboxPlotter.width.toFixed(2)} ×{' '}
                    {result.stats.bboxPlotter.height.toFixed(2)} mm
                  </span>
                  <span className="text-[11px] font-mono text-slate-400 block">
                    X:{result.stats.bboxPlotter.minX.toFixed(1)}..
                    {result.stats.bboxPlotter.maxX.toFixed(1)} | Y:
                    {result.stats.bboxPlotter.minY.toFixed(1)}..
                    {result.stats.bboxPlotter.maxY.toFixed(1)}
                  </span>
                </div>

                <div className="bg-slate-900 border border-slate-800 rounded-xl p-3">
                  <span className="text-[11px] text-slate-400 block">
                    Tempo Estimado & Segurança
                  </span>
                  <span className="text-lg font-bold font-mono text-indigo-300">
                    {Math.ceil(result.stats.estimatedTimeSec)} s
                  </span>
                  <span className="text-[11px] text-emerald-400 flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Zero Extrusão E / Zero Aquec.
                  </span>
                </div>
              </div>

              {/* Raw G-Code Inspector */}
              <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-800 bg-slate-900/90">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-indigo-400">
                      Inspeção de Código G-Code ({result.stats.totalLines} linhas)
                    </span>
                    <span className="text-[11px] font-mono text-slate-400">
                      {effectiveFileBaseName}.gcode
                    </span>
                    {isGcodeDirty && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                        Aguardando atualização
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {isGcodeDirty && (
                      <button
                        type="button"
                        onClick={handleCommitAndGenerateGcode}
                        className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold shadow transition"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        Atualizar Código G-Code
                      </button>
                    )}
                    <button
                      onClick={() => {
                        const latest = handleCommitAndGenerateGcode() || result;
                        if (!latest) return;
                        navigator.clipboard.writeText(latest.gcode);
                        setCopiedGcode(true);
                        setTimeout(() => setCopiedGcode(false), 2000);
                      }}
                      className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium transition"
                    >
                      {copiedGcode ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          Copiado!
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copiar G-Code
                        </>
                      )}
                    </button>
                  </div>
                </div>
                <textarea
                  readOnly
                  value={result.gcode}
                  className="w-full h-48 bg-slate-950 text-slate-300 font-mono text-xs p-3 focus:outline-none resize-y"
                />
              </div>
            </div>
          </div>
        )}
      </main>

      {result && (
        <DirectSendModal
          isOpen={isDirectSendOpen}
          onClose={() => setIsDirectSendOpen(false)}
          result={result}
          fileSlug={effectiveFileBaseName}
          customFileName={customFileName}
          onChangeCustomFileName={setCustomFileName}
        />
      )}
    </div>
  );
}
export default App;

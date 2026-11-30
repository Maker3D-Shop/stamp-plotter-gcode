import React, { useEffect, useRef, useState } from 'react';
import { GCodeSegment, PlotterConfig, StampInstance } from '../types';
import { computeStampPressureZOffset } from '../contourSpiralEngine';
import { getItemLocalSizeMm } from '../vectorEngine';
import {
  Play,
  Pause,
  RotateCcw,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Eye,
  EyeOff,
  Move,
  Hand,
} from 'lucide-react';

interface PlotterCanvasProps {
  segments: GCodeSegment[];
  stamps: StampInstance[];
  selectedStampId: string;
  config: PlotterConfig;
  showTravelG0: boolean;
  onToggleTravelG0: () => void;
  onMoveStamp?: (stampId: string, newXMm: number, newYMm: number) => void;
  onSelectStamp?: (stampId: string) => void;
}

export const PlotterCanvas: React.FC<PlotterCanvasProps> = ({
  segments,
  stamps,
  selectedStampId,
  config,
  showTravelG0,
  onToggleTravelG0,
  onMoveStamp,
  onSelectStamp,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [progressIdx, setProgressIdx] = useState<number>(segments.length);
  const [speedMultiplier, setSpeedMultiplier] = useState<number>(15);
  const [dragTool, setDragTool] = useState<'move_piece' | 'pan_camera'>('move_piece');

  // Camera view in mm: centerX, centerY, scale (px per mm)
  const [view, setView] = useState<{ cx: number; cy: number; pxPerMm: number }>({
    cx: 64.5,
    cy: 57.5,
    pxPerMm: 18,
  });

  const dragModeRef = useRef<'none' | 'pan' | 'move_item'>('none');
  const draggedItemIdRef = useRef<string | null>(null);
  const dragStartRef = useRef<{
    x: number;
    y: number;
    cx: number;
    cy: number;
    itemX: number;
    itemY: number;
  }>({
    x: 0,
    y: 0,
    cx: 0,
    cy: 0,
    itemX: 0,
    itemY: 0,
  });

  // Reset slider to full when segments change
  useEffect(() => {
    setIsPlaying(false);
    setProgressIdx(segments.length);
  }, [segments]);

  const getScaledSize = (s: StampInstance) => {
    const local = getItemLocalSizeMm(s);
    const scale = config.globalScalePct / 100;
    return { w: local.w * scale, h: local.h * scale };
  };

  // Auto-fit bounding box helper
  const fitToStamps = () => {
    const active = stamps.filter((s) => s.enabled);
    if (active.length === 0) {
      setView({
        cx: config.bedWidthMm / 2,
        cy: config.bedHeightMm / 2,
        pxPerMm: 2.2,
      });
      return;
    }
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    for (const s of active) {
      const sz = getScaledSize(s);
      const x1 = s.xMm + config.penOffsetXMm;
      const y1 = s.yMm + config.penOffsetYMm;
      const x2 = x1 + sz.w;
      const y2 = y1 + sz.h;
      if (x1 < minX) minX = x1;
      if (y1 < minY) minY = y1;
      if (x2 > maxX) maxX = x2;
      if (y2 > maxY) maxY = y2;
    }
    const pad = 8;
    const spanX = Math.max(10, maxX - minX + pad * 2);
    const spanY = Math.max(10, maxY - minY + pad * 2);
    const canvas = canvasRef.current;
    const cw = canvas ? canvas.clientWidth : 700;
    const ch = canvas ? canvas.clientHeight : 440;
    const pxPerMm = Math.min(cw / spanX, ch / spanY);
    setView({
      cx: (minX + maxX) / 2,
      cy: (minY + maxY) / 2,
      pxPerMm: Math.max(1.2, Math.min(40, pxPerMm)),
    });
  };

  const fitFullBed = () => {
    const canvas = canvasRef.current;
    const cw = canvas ? canvas.clientWidth : 700;
    const ch = canvas ? canvas.clientHeight : 440;
    const pxPerMm = Math.min(
      (cw - 60) / config.bedWidthMm,
      (ch - 60) / config.bedHeightMm
    );
    setView({
      cx: config.bedWidthMm / 2,
      cy: config.bedHeightMm / 2,
      pxPerMm: Math.max(1, pxPerMm),
    });
  };

  // Animation loop
  useEffect(() => {
    if (!isPlaying) return;
    let animId: number;
    const step = () => {
      setProgressIdx((prev) => {
        if (prev >= segments.length) {
          setIsPlaying(false);
          return segments.length;
        }
        return Math.min(segments.length, prev + speedMultiplier);
      });
      animId = requestAnimationFrame(step);
    };
    animId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(animId);
  }, [isPlaying, segments.length, speedMultiplier]);

  // Render canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    ctx.scale(dpr, dpr);

    const W = rect.width;
    const H = rect.height;

    // Convert plotter mm (X right, Y up) to screen px (X right, Y down)
    const toScreenX = (xMm: number) => W / 2 + (xMm - view.cx) * view.pxPerMm;
    const toScreenY = (yMm: number) => H / 2 - (yMm - view.cy) * view.pxPerMm;

    // Background
    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, W, H);

    // Draw bed rectangle
    const bedX0 = toScreenX(0);
    const bedY0 = toScreenY(config.bedHeightMm);
    const bedW = config.bedWidthMm * view.pxPerMm;
    const bedH = config.bedHeightMm * view.pxPerMm;

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(bedX0, bedY0, bedW, bedH);

    // Draw millimeter grid inside bed
    const gridStepMinor = view.pxPerMm >= 10 ? 1 : view.pxPerMm >= 4 ? 5 : 10;
    const gridStepMajor = view.pxPerMm >= 10 ? 5 : 20;

    ctx.lineWidth = 1;
    for (let x = 0; x <= config.bedWidthMm; x += gridStepMinor) {
      const sx = toScreenX(x);
      if (sx < 0 || sx > W) continue;
      const isMajor = x % gridStepMajor === 0;
      ctx.strokeStyle = isMajor
        ? 'rgba(148, 163, 184, 0.20)'
        : 'rgba(148, 163, 184, 0.07)';
      ctx.beginPath();
      ctx.moveTo(sx, Math.max(0, bedY0));
      ctx.lineTo(sx, Math.min(H, bedY0 + bedH));
      ctx.stroke();

      if (isMajor && view.pxPerMm >= 3) {
        ctx.fillStyle = '#64748b';
        ctx.font = '10px monospace';
        ctx.fillText(`${x}`, sx + 2, Math.min(H - 6, bedY0 + bedH - 4));
      }
    }

    for (let y = 0; y <= config.bedHeightMm; y += gridStepMinor) {
      const sy = toScreenY(y);
      if (sy < 0 || sy > H) continue;
      const isMajor = y % gridStepMajor === 0;
      ctx.strokeStyle = isMajor
        ? 'rgba(148, 163, 184, 0.20)'
        : 'rgba(148, 163, 184, 0.07)';
      ctx.beginPath();
      ctx.moveTo(Math.max(0, bedX0), sy);
      ctx.lineTo(Math.min(W, bedX0 + bedW), sy);
      ctx.stroke();

      if (isMajor && view.pxPerMm >= 3) {
        ctx.fillStyle = '#64748b';
        ctx.font = '10px monospace';
        ctx.fillText(`${y}`, Math.max(4, bedX0 + 4), sy - 2);
      }
    }

    // Bed border
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(bedX0, bedY0, bedW, bedH);

    // Draw item bounding boxes & drag handles
    for (const s of stamps.filter((st) => st.enabled)) {
      const sz = getScaledSize(s);
      const ox = s.xMm + config.penOffsetXMm;
      const oy = s.yMm + config.penOffsetYMm;
      const sx = toScreenX(ox);
      const syTop = toScreenY(oy + sz.h);
      const isSel = s.id === selectedStampId;

      ctx.save();
      ctx.strokeStyle = isSel
        ? 'rgba(56, 189, 248, 0.85)'
        : 'rgba(99, 102, 241, 0.35)';
      ctx.setLineDash(isSel ? [6, 3] : [4, 4]);
      ctx.lineWidth = isSel ? 1.5 : 1;
      ctx.strokeRect(sx, syTop, sz.w * view.pxPerMm, sz.h * view.pxPerMm);

      if (isSel) {
        ctx.fillStyle = 'rgba(56, 189, 248, 0.9)';
        ctx.font = 'bold 10px monospace';
        const kindTag =
          s.kind === 'mandala'
            ? 'MANDALA'
            : s.kind === 'image'
              ? 'IMAGEM'
              : s.kind === 'handwriting'
                ? 'ESCRITA'
                : 'CARIMBO';
        ctx.fillText(
          `${kindTag} (${s.xMm.toFixed(1)}, ${s.yMm.toFixed(1)} mm)`,
          sx + 3,
          Math.max(12, syTop - 4)
        );
      }
      ctx.restore();
    }

    // Draw G-Code segments up to progressIdx
    const limit = Math.min(progressIdx, segments.length);

    // 1. Travel G0 lines
    if (showTravelG0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(249, 115, 22, 0.38)';
      ctx.lineWidth = 0.9;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      for (let i = 0; i < limit; i++) {
        const seg = segments[i];
        if (seg.type !== 'G0') continue;
        ctx.moveTo(toScreenX(seg.from.x), toScreenY(seg.from.y));
        ctx.lineTo(toScreenX(seg.to.x), toScreenY(seg.to.y));
      }
      ctx.stroke();
      ctx.restore();
    }

    // 2. Pen Draw G1 lines (with realistic 4-bucket tonal graphite shading or stamp pressure visualization)
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const tipMm = config.penTipDiameterMm || 0.25;
    const baseLineW = Math.max(1.1, tipMm * view.pxPerMm);
    const inkColor = config.penInkColorHex || '#38bdf8';

    const hasTonalSegments =
      limit > 0 &&
      segments.some((s) => s.type === 'G1' && s.toneDarkness !== undefined);

    if (hasTonalSegments) {
      // Group into 4 fast tonal graphite buckets (Light, Mid-Light, Mid-Dark, Deep Shadow) -> 60 FPS even with 25,000+ rose lines!
      const buckets = [
        { min: 0.0, max: 0.35, alpha: 0.26, widthMult: 0.65 },
        { min: 0.35, max: 0.6, alpha: 0.48, widthMult: 0.85 },
        { min: 0.6, max: 0.82, alpha: 0.74, widthMult: 1.05 },
        { min: 0.82, max: 2.0, alpha: 0.98, widthMult: 1.25 },
      ];
      ctx.strokeStyle = inkColor;
      for (const b of buckets) {
        ctx.globalAlpha = b.alpha;
        ctx.lineWidth = Math.max(0.6, baseLineW * b.widthMult);
        ctx.beginPath();
        for (let i = 0; i < limit; i++) {
          const seg = segments[i];
          if (seg.type !== 'G1') continue;
          const tone = seg.toneDarkness ?? 0.85;
          if (tone < b.min || tone >= b.max) continue;
          ctx.moveTo(toScreenX(seg.from.x), toScreenY(seg.from.y));
          ctx.lineTo(toScreenX(seg.to.x), toScreenY(seg.to.y));
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    } else {
      const useBatchedFastDraw =
        dragModeRef.current === 'move_item' ||
        limit > 4500 ||
        !config.stampEffectEnabled ||
        (config.stampZVariationMm ?? 0.18) <= 0.001;

      if (!useBatchedFastDraw) {
        const maxVar = config.stampZVariationMm ?? 0.18;
        for (let i = 0; i < limit; i++) {
          const seg = segments[i];
          if (seg.type !== 'G1') continue;
          const zOff = computeStampPressureZOffset(seg.to.x, seg.to.y, maxVar);
          const norm = Math.min(1, zOff / Math.max(0.01, maxVar));
          const alpha = Math.max(0.28, 1 - norm * 0.68);
          ctx.strokeStyle = inkColor;
          ctx.globalAlpha = alpha;
          ctx.lineWidth = Math.max(0.7, baseLineW * (1 - norm * 0.45));
          ctx.beginPath();
          ctx.moveTo(toScreenX(seg.from.x), toScreenY(seg.from.y));
          ctx.lineTo(toScreenX(seg.to.x), toScreenY(seg.to.y));
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      } else {
        ctx.strokeStyle = inkColor;
        ctx.lineWidth = baseLineW;
        ctx.beginPath();
        for (let i = 0; i < limit; i++) {
          const seg = segments[i];
          if (seg.type !== 'G1') continue;
          ctx.moveTo(toScreenX(seg.from.x), toScreenY(seg.from.y));
          ctx.lineTo(toScreenX(seg.to.x), toScreenY(seg.to.y));
        }
        ctx.stroke();
      }
    }
    ctx.restore();

    // 3. Animated pen tip cursor
    if (limit > 0 && limit <= segments.length) {
      const activeSeg = segments[limit - 1];
      const tipX = toScreenX(activeSeg.to.x);
      const tipY = toScreenY(activeSeg.to.y);
      const isDown = activeSeg.type === 'G1';

      ctx.save();
      ctx.beginPath();
      ctx.arc(tipX, tipY, isDown ? 5 : 4, 0, Math.PI * 2);
      ctx.fillStyle = isDown ? '#22c55e' : '#f97316';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
      ctx.restore();
    }
  }, [segments, stamps, selectedStampId, config, showTravelG0, progressIdx, view]);

  const screenToPlotterMm = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const xMm = view.cx + (sx - rect.width / 2) / view.pxPerMm;
    const yMm = view.cy - (sy - rect.height / 2) / view.pxPerMm;
    return { x: xMm, y: yMm };
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const ptMm = screenToPlotterMm(e.clientX, e.clientY);

    // Check if user clicked inside an enabled item when in 'move_piece' mode
    if (dragTool === 'move_piece' && onMoveStamp) {
      const active = stamps.filter((s) => s.enabled);
      // Prioritize selected item first, then others
      const ordered = [
        ...active.filter((s) => s.id === selectedStampId),
        ...active.filter((s) => s.id !== selectedStampId),
      ];
      for (const s of ordered) {
        const sz = getScaledSize(s);
        const x1 = s.xMm + config.penOffsetXMm;
        const y1 = s.yMm + config.penOffsetYMm;
        const x2 = x1 + sz.w;
        const y2 = y1 + sz.h;
        if (
          ptMm.x >= x1 - 2 &&
          ptMm.x <= x2 + 2 &&
          ptMm.y >= y1 - 2 &&
          ptMm.y <= y2 + 2
        ) {
          dragModeRef.current = 'move_item';
          draggedItemIdRef.current = s.id;
          if (onSelectStamp && s.id !== selectedStampId) {
            onSelectStamp(s.id);
          }
          dragStartRef.current = {
            x: e.clientX,
            y: e.clientY,
            cx: view.cx,
            cy: view.cy,
            itemX: s.xMm,
            itemY: s.yMm,
          };
          return;
        }
      }
    }

    // Default to panning camera
    dragModeRef.current = 'pan';
    draggedItemIdRef.current = null;
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      cx: view.cx,
      cy: view.cy,
      itemX: 0,
      itemY: 0,
    };
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (dragModeRef.current === 'none') return;
    const dxPx = e.clientX - dragStartRef.current.x;
    const dyPx = e.clientY - dragStartRef.current.y;

    if (
      dragModeRef.current === 'move_item' &&
      draggedItemIdRef.current &&
      onMoveStamp
    ) {
      const item = stamps.find((s) => s.id === draggedItemIdRef.current);
      if (item?.locked) return;
      const sz = item ? getScaledSize(item) : { w: 29, h: 15 };
      const snap = config.snapToGridMm && config.snapToGridMm > 0 ? config.snapToGridMm : 0.1;
      const rawX = Math.max(
        0,
        Math.min(
          config.bedWidthMm - sz.w,
          dragStartRef.current.itemX + dxPx / view.pxPerMm
        )
      );
      const rawY = Math.max(
        0,
        Math.min(
          config.bedHeightMm - sz.h,
          dragStartRef.current.itemY - dyPx / view.pxPerMm
        )
      );
      const newX = Number((Math.round(rawX / snap) * snap).toFixed(1));
      const newY = Number((Math.round(rawY / snap) * snap).toFixed(1));
      onMoveStamp(draggedItemIdRef.current, newX, newY);
      return;
    }

    setView((prev) => ({
      ...prev,
      cx: dragStartRef.current.cx - dxPx / prev.pxPerMm,
      cy: dragStartRef.current.cy + dyPx / prev.pxPerMm,
    }));
  };

  const handleMouseUp = () => {
    dragModeRef.current = 'none';
    draggedItemIdRef.current = null;
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.15 : 0.87;
    setView((prev) => ({
      ...prev,
      pxPerMm: Math.max(1, Math.min(80, prev.pxPerMm * factor)),
    }));
  };

  const currentSeg =
    progressIdx > 0
      ? segments[Math.min(progressIdx - 1, segments.length - 1)]
      : null;

  return (
    <div className="flex flex-col bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-lg">
      {/* Top Canvas Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-slate-900/90 border-b border-slate-800">
        <div className="flex items-center gap-3">
          <span className="text-xs font-semibold uppercase tracking-wider text-indigo-400">
            Simulador 2D Interativo (1:1 mm)
          </span>
          <div className="flex items-center bg-slate-950 p-0.5 rounded-lg border border-slate-800">
            <button
              type="button"
              onClick={() => setDragTool('move_piece')}
              className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold transition ${
                dragTool === 'move_piece'
                  ? 'bg-sky-600 text-white shadow'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Arrastar a peça diretamente sobre a mesa"
            >
              <Move className="w-3 h-3" />
              Mover Peça
            </button>
            <button
              type="button"
              onClick={() => setDragTool('pan_camera')}
              className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold transition ${
                dragTool === 'pan_camera'
                  ? 'bg-indigo-600 text-white shadow'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Arrastar a câmera pelo canvas"
            >
              <Hand className="w-3 h-3" />
              Mover Câmera
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={onToggleTravelG0}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium border transition ${
              showTravelG0
                ? 'bg-orange-500/15 text-orange-300 border-orange-500/40'
                : 'bg-slate-800 text-slate-400 border-slate-700'
            }`}
            title="Mostrar/Ocultar viagens no ar (G0)"
          >
            {showTravelG0 ? (
              <Eye className="w-3.5 h-3.5" />
            ) : (
              <EyeOff className="w-3.5 h-3.5" />
            )}
            Viagens G0
          </button>

          <button
            onClick={() =>
              setView((v) => ({ ...v, pxPerMm: Math.min(80, v.pxPerMm * 1.25) }))
            }
            className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700"
            title="Mais Zoom"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() =>
              setView((v) => ({ ...v, pxPerMm: Math.max(1, v.pxPerMm * 0.8) }))
            }
            className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700"
            title="Menos Zoom"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={fitToStamps}
            className="px-2.5 py-1 rounded bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-500/40 text-xs font-medium"
            title="Focar na(s) Peça(s)"
          >
            Focar Peça
          </button>
          <button
            onClick={fitFullBed}
            className="flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-xs"
            title="Ver Mesa Completa"
          >
            <Maximize2 className="w-3 h-3" />
            Mesa ({config.bedWidthMm}×{config.bedHeightMm})
          </button>
        </div>
      </div>

      {/* Main 2D Canvas */}
      <div className="relative w-full h-[430px] select-none">
        <canvas
          ref={canvasRef}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
          onWheel={handleWheel}
          className={`w-full h-full block ${
            dragTool === 'move_piece'
              ? 'cursor-move'
              : 'cursor-grab active:cursor-grabbing'
          }`}
        />

        {/* Live Telemetry Overlay */}
        <div className="absolute bottom-3 left-3 bg-slate-950/85 backdrop-blur border border-slate-800 rounded-lg px-3 py-1.5 text-xs font-mono text-slate-300 flex items-center gap-4 pointer-events-none">
          <span>
            Zoom: <strong>{view.pxPerMm.toFixed(1)} px/mm</strong>
          </span>
          {currentSeg && (
            <>
              <span>
                Ponta:{' '}
                <strong className="text-sky-400">
                  X={currentSeg.to.x.toFixed(2)} Y={currentSeg.to.y.toFixed(2)} mm
                </strong>
              </span>
              <span>
                Estado:{' '}
                <strong
                  className={
                    currentSeg.type === 'G1'
                      ? 'text-emerald-400'
                      : 'text-orange-400'
                  }
                >
                  {currentSeg.type === 'G1' ? 'RISCANDO (G1)' : 'VIAGEM AR (G0)'}
                </strong>
              </span>
            </>
          )}
        </div>
      </div>

      {/* Bottom Animation Playback Controls */}
      <div className="flex flex-wrap items-center gap-3 px-4 py-2.5 bg-slate-950/90 border-t border-slate-800">
        <button
          onClick={() => {
            if (progressIdx >= segments.length) {
              setProgressIdx(0);
            }
            setIsPlaying((p) => !p);
          }}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow transition"
        >
          {isPlaying ? (
            <Pause className="w-3.5 h-3.5" />
          ) : (
            <Play className="w-3.5 h-3.5" />
          )}
          {isPlaying ? 'Pausar' : 'Simular Plotagem'}
        </button>

        <button
          onClick={() => {
            setIsPlaying(false);
            setProgressIdx(0);
          }}
          className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700"
          title="Reiniciar do Zero"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>

        <div className="flex-1 flex items-center gap-3 min-w-[200px]">
          <input
            type="range"
            min={0}
            max={segments.length}
            value={progressIdx}
            onChange={(e) => {
              setIsPlaying(false);
              setProgressIdx(Number(e.target.value));
            }}
            className="w-full accent-indigo-500 cursor-pointer"
          />
          <span className="text-xs font-mono text-slate-400 whitespace-nowrap w-28 text-right">
            {progressIdx} / {segments.length} segs
          </span>
        </div>

        <div className="flex items-center gap-1.5 text-xs text-slate-400">
          <span>Vel.:</span>
          {[3, 15, 45].map((spd) => (
            <button
              key={spd}
              onClick={() => setSpeedMultiplier(spd)}
              className={`px-2 py-0.5 rounded border text-xs ${
                speedMultiplier === spd
                  ? 'bg-indigo-600/30 border-indigo-500 text-indigo-200'
                  : 'bg-slate-800 border-slate-700 text-slate-400'
              }`}
            >
              {spd === 3 ? '1x' : spd === 15 ? '5x' : '15x'}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

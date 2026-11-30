import React, { useRef } from 'react';
import { GCodeSegment, PlotterConfig, StampInstance } from '../types';
import { getItemLocalSizeMm } from '../vectorEngine';
import { Compass, Crosshair } from 'lucide-react';

interface MiniPlateMapProps {
  stamps: StampInstance[];
  selectedStampId: string;
  config: PlotterConfig;
  segments: GCodeSegment[];
  onMoveSelectedStamp: (newXMm: number, newYMm: number) => void;
  onSelectStamp: (id: string) => void;
}

export const MiniPlateMap: React.FC<MiniPlateMapProps> = ({
  stamps,
  selectedStampId,
  config,
  segments,
  onMoveSelectedStamp,
  onSelectStamp,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const isDraggingRef = useRef<boolean>(false);

  const bedW = config.bedWidthMm || 256;
  const bedH = config.bedHeightMm || 256;

  const selectedStamp =
    stamps.find((s) => s.id === selectedStampId) || stamps[0];

  const getScaledSize = (s?: StampInstance) => {
    if (!s) return { w: 29.0, h: 15.05 };
    const local = getItemLocalSizeMm(s);
    const scale = config.globalScalePct / 100;
    return {
      w: local.w * scale,
      h: local.h * scale,
    };
  };

  const { w: stampW, h: stampH } = getScaledSize(selectedStamp);

  const clientToBedMm = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    const relX = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const relY = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    // SVG Y goes down (0 at top = bedH, 1 at bottom = 0)
    const xMm = relX * bedW - stampW / 2;
    const yMm = (1 - relY) * bedH - stampH / 2;
    const clampedX = Math.max(0, Math.min(bedW - stampW, Number(xMm.toFixed(1))));
    const clampedY = Math.max(0, Math.min(bedH - stampH, Number(yMm.toFixed(1))));
    return { x: clampedX, y: clampedY };
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    isDraggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = clientToBedMm(e.clientX, e.clientY);
    if (pt) {
      onMoveSelectedStamp(pt.x, pt.y);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!isDraggingRef.current) return;
    const pt = clientToBedMm(e.clientX, e.clientY);
    if (pt) {
      onMoveSelectedStamp(pt.x, pt.y);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    isDraggingRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  // Quick position presets on the Bambu Lab A1 plate
  const applyQuickZone = (
    zone: 'origin50' | 'center' | 'top_left' | 'bottom_left' | 'top_right'
  ) => {
    if (zone === 'origin50') {
      onMoveSelectedStamp(50, 50);
    } else if (zone === 'center') {
      onMoveSelectedStamp(
        Number(Math.max(0, (bedW - stampW) / 2).toFixed(1)),
        Number(Math.max(0, (bedH - stampH) / 2).toFixed(1))
      );
    } else if (zone === 'top_left') {
      onMoveSelectedStamp(
        20,
        Number(Math.max(0, bedH - stampH - 25).toFixed(1))
      );
    } else if (zone === 'bottom_left') {
      onMoveSelectedStamp(20, 20);
    } else if (zone === 'top_right') {
      onMoveSelectedStamp(
        Number(Math.max(0, bedW - stampW - 20).toFixed(1)),
        Number(Math.max(0, bedH - stampH - 25).toFixed(1))
      );
    }
  };

  // Sample G1 segments for mini preview on plate
  const g1PreviewPath = React.useMemo(() => {
    const parts: string[] = [];
    const step = segments.length > 3500 ? 4 : segments.length > 1500 ? 2 : 1;
    for (let i = 0; i < segments.length; i += step) {
      const seg = segments[i];
      if (seg.type !== 'G1') continue;
      const y1 = bedH - seg.from.y;
      const y2 = bedH - seg.to.y;
      parts.push(
        `M${seg.from.x.toFixed(1)},${y1.toFixed(1)}L${seg.to.x.toFixed(1)},${y2.toFixed(1)}`
      );
    }
    return parts.join('');
  }, [segments, bedH]);

  return (
    <div className="bg-slate-950/90 border border-slate-800 rounded-xl p-3 space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-bold uppercase tracking-wider text-sky-400 flex items-center gap-1.5">
          <Compass className="w-3.5 h-3.5" />
          Mini Visualizador da Placa ({bedW}×{bedH} mm — Bambu Lab A1)
        </span>
        <span className="text-[10px] text-emerald-400 font-medium">
          Arraste a peça em tempo real (60 FPS)
        </span>
      </div>

      <div className="flex flex-col sm:flex-row items-center gap-3">
        {/* Interactive Build Plate SVG */}
        <div className="relative w-44 h-44 shrink-0 select-none">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${bedW} ${bedH}`}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            className="w-full h-full rounded-lg border-2 border-slate-700 bg-slate-900 cursor-crosshair shadow-inner"
          >
            {/* Bambu Lab PEI Textured Plate Grid (every 32mm / 50mm) */}
            {[50, 100, 128, 150, 200, 250].map((v) =>
              v < bedW ? (
                <line
                  key={`gx_${v}`}
                  x1={v}
                  y1={0}
                  x2={v}
                  y2={bedH}
                  stroke={
                    v === 128
                      ? 'rgba(56,189,248,0.22)'
                      : 'rgba(148,163,184,0.12)'
                  }
                  strokeWidth={v === 128 ? 1.2 : 0.8}
                  strokeDasharray={v === 128 ? '3,3' : undefined}
                />
              ) : null
            )}
            {[50, 100, 128, 150, 200, 250].map((v) =>
              v < bedH ? (
                <line
                  key={`gy_${v}`}
                  x1={0}
                  y1={bedH - v}
                  x2={bedW}
                  y2={bedH - v}
                  stroke={
                    v === 128
                      ? 'rgba(56,189,248,0.22)'
                      : 'rgba(148,163,184,0.12)'
                  }
                  strokeWidth={v === 128 ? 1.2 : 0.8}
                  strokeDasharray={v === 128 ? '3,3' : undefined}
                />
              ) : null
            )}

            {/* Bambu Lab A1 Rear Wiper Tab visual */}
            <rect
              x={bedW * 0.35}
              y={0}
              width={bedW * 0.3}
              height={5}
              fill="#334155"
              rx={1}
            />

            {/* Origin (0,0) Home Marker at bottom-left + Travel Line to Selected Item */}
            <circle cx={4} cy={bedH - 4} r={4.5} fill="#f97316" />
            {selectedStamp && (
              <line
                x1={0}
                y1={bedH}
                x2={selectedStamp.xMm + config.penOffsetXMm}
                y2={bedH - (selectedStamp.yMm + config.penOffsetYMm)}
                stroke="#f97316"
                strokeWidth={1.3}
                strokeDasharray="4,3"
                opacity={0.75}
              />
            )}

            {/* All active items rectangles */}
            {stamps
              .filter((s) => s.enabled)
              .map((s) => {
                const isSel = s.id === selectedStamp?.id;
                const sz = getScaledSize(s);
                const xPlot = s.xMm + config.penOffsetXMm;
                const yPlotTop = bedH - (s.yMm + config.penOffsetYMm + sz.h);
                const kind = s.kind || 'stamp';
                const strokeColor = isSel
                  ? '#38bdf8'
                  : kind === 'mandala'
                    ? '#f59e0b'
                    : kind === 'image'
                      ? '#10b981'
                      : '#818cf8';
                return (
                  <g
                    key={s.id}
                    onClick={(ev) => {
                      ev.stopPropagation();
                      onSelectStamp(s.id);
                    }}
                  >
                    <rect
                      x={xPlot}
                      y={yPlotTop}
                      width={sz.w}
                      height={sz.h}
                      fill={
                        isSel
                          ? 'rgba(56, 189, 248, 0.22)'
                          : 'rgba(99, 102, 241, 0.14)'
                      }
                      stroke={strokeColor}
                      strokeWidth={isSel ? 2.2 : 1.2}
                      rx={1.5}
                    />
                  </g>
                );
              })}

            {/* Actual G1 Toolpath mini render on the plate */}
            {g1PreviewPath && (
              <path
                d={g1PreviewPath}
                stroke="#38bdf8"
                strokeWidth={1.1}
                fill="none"
                pointerEvents="none"
              />
            )}
          </svg>

          {/* Corner labels */}
          <span className="absolute bottom-1 left-1.5 text-[9px] font-mono text-orange-400 bg-slate-950/80 px-1 rounded pointer-events-none">
            HOME (0,0)
          </span>
          <span className="absolute top-1 right-1.5 text-[9px] font-mono text-slate-400 bg-slate-950/80 px-1 rounded pointer-events-none">
            ({bedW},{bedH})
          </span>
        </div>

        {/* Right Side Plate Info & Quick Zone Buttons */}
        <div className="flex-1 space-y-2 w-full">
          {selectedStamp && (
            <div className="bg-slate-900 border border-slate-800 rounded-lg p-2.5 text-xs space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Origem da Peça:</span>
                <span className="font-mono font-bold text-sky-400">
                  X={selectedStamp.xMm.toFixed(1)} | Y={selectedStamp.yMm.toFixed(1)} mm
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Tamanho da Peça:</span>
                <span className="font-mono text-emerald-400">
                  {stampW.toFixed(1)} × {stampH.toFixed(1)} mm
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Limites na Placa:</span>
                <span className="font-mono text-slate-300 text-[11px]">
                  X: {selectedStamp.xMm.toFixed(1)}..
                  {(selectedStamp.xMm + stampW).toFixed(1)} | Y:{' '}
                  {selectedStamp.yMm.toFixed(1)}..
                  {(selectedStamp.yMm + stampH).toFixed(1)}
                </span>
              </div>
            </div>
          )}

          <div className="space-y-1">
            <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold block">
              Atalhos de Posição na Placa A1:
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => applyQuickZone('center')}
                className="flex items-center justify-center gap-1 px-2 py-1.5 rounded bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 text-[11px] font-semibold transition"
              >
                <Crosshair className="w-3 h-3" />
                Centro da Placa
              </button>
              <button
                type="button"
                onClick={() => applyQuickZone('origin50')}
                className="px-2 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-medium transition"
              >
                Golden (50, 50 mm)
              </button>
              <button
                type="button"
                onClick={() => applyQuickZone('bottom_left')}
                className="px-2 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-[11px] transition"
              >
                Frente Esq. (20, 20)
              </button>
              <button
                type="button"
                onClick={() => applyQuickZone('top_left')}
                className="px-2 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-[11px] transition"
              >
                Topo Esq. Caderno
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

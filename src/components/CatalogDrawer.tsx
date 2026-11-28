import React from 'react';
import vistosData from '../../data/vistos_processados.json';
import calibrationData from '../../data/calibration_report.json';
import { CheckCircle2, AlertTriangle, Download, Layers, Sparkles, Crosshair } from 'lucide-react';

export interface ProcessedVisto {
  id: number;
  coluna: string;
  ordem_coluna: number;
  data_completa: string;
  dia: string;
  mes: string;
  ano: string;
  anotacao_capitulo: string | null;
  turma_caderno: string | null;
  bbox_px: {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    largura_px: number;
    altura_px: number;
  };
  posicao_estimada_folha_mm: {
    x_mm: number;
    y_mm: number;
  };
  inclinacao_detectada_graus: number;
  falha_tinta_parcial: boolean;
  referencia_calibracao: boolean;
  metricas_tinta: {
    contraste_p99: number;
    densidade_tinta_pct: number;
  };
  arquivo_recorte: string;
}

interface CatalogDrawerProps {
  onLoadSingleVisto: (visto: ProcessedVisto, useSheetPos: boolean) => void;
  onImportAllBatch: () => void;
}

export const CatalogDrawer: React.FC<CatalogDrawerProps> = ({
  onLoadSingleVisto,
  onImportAllBatch,
}) => {
  const vistos = vistosData.vistos as ProcessedVisto[];

  return (
    <div className="space-y-6">
      {/* Calibration Summary Banner */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 text-xs font-semibold rounded bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
              Fonte de Verdade Calibrada 1:1
            </span>
            <h2 className="text-base font-bold text-white">
              Catálogo dos 12 Vistos Extraídos ({vistosData.origem_imagem})
            </h2>
          </div>
          <p className="text-xs text-slate-400">
            Escala calibrada: <strong>{calibrationData.fator_escala_calibrado_mm_por_px} mm/px</strong> ({calibrationData.linhas_pauta_detectadas_na_folha} pautas escolares detectadas) • Visto Mestre #{calibrationData.visto_mestre_calibracao.id} (<strong>{calibrationData.visto_mestre_calibracao.data}</strong>) • Coluna Esquerda: 9 vistos | Coluna Direita: 3 vistos.
          </p>
        </div>

        <button
          onClick={onImportAllBatch}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-lg transition shrink-0"
        >
          <Layers className="w-4 h-4" />
          Importar Lote dos 12 Vistos na Folha (A4)
        </button>
      </div>

      {/* 1:1 Calibration Overlay Reference Card */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              Sobreposição de Calibração 1:1 (Visto Mestre #08 — 07 OUT. 2026)
            </span>
            <span className="text-[11px] font-mono text-slate-400">29.0 × 15.05 mm</span>
          </div>
          <img
            src={vistosData.sobreposicao_calibracao}
            alt="Sobreposição 1:1"
            className="w-full rounded-lg border border-slate-800 bg-white object-contain max-h-48"
          />
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-300">
              Prévia Golden G-Code de Referência (samples/preview_gcode_07_OUT_2026.png)
            </span>
            <span className="text-[11px] font-mono text-emerald-400">497 traços | 689.9 mm</span>
          </div>
          <img
            src="samples/preview_gcode_07_OUT_2026.png"
            alt="Golden G-code Preview"
            className="w-full rounded-lg border border-slate-800 bg-white object-contain max-h-48"
          />
        </div>
      </div>

      {/* Grid of 12 Processed Vistos */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {vistos.map((v) => (
          <div
            key={v.id}
            className={`flex flex-col justify-between rounded-xl border p-3.5 transition ${
              v.referencia_calibracao
                ? 'bg-indigo-950/30 border-indigo-500/50 shadow-md'
                : 'bg-slate-900 border-slate-800 hover:border-slate-700'
            }`}
          >
            <div className="space-y-2.5">
              {/* Header badges */}
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-bold text-white font-mono">
                  #{String(v.id).padStart(2, '0')} • {v.data_completa}
                </span>
                <div className="flex items-center gap-1">
                  {v.turma_caderno && (
                    <span
                      className={`px-1.5 py-0.5 text-[10px] font-bold rounded ${
                        v.turma_caderno === 'Q1'
                          ? 'bg-sky-500/20 text-sky-300 border border-sky-500/30'
                          : 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                      }`}
                    >
                      {v.turma_caderno}
                    </span>
                  )}
                  {v.referencia_calibracao && (
                    <span
                      className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 flex items-center gap-0.5"
                      title="Visto de Referência Limpa usado na Calibração"
                    >
                      <CheckCircle2 className="w-2.5 h-2.5" />
                      Ref
                    </span>
                  )}
                </div>
              </div>

              {/* Thumbnail image */}
              <div className="relative bg-white rounded-lg overflow-hidden border border-slate-700 h-28 flex items-center justify-center p-1">
                <img
                  src={v.arquivo_recorte}
                  alt={`Visto ${v.id} - ${v.data_completa}`}
                  className="max-h-full max-w-full object-contain"
                />
              </div>

              {/* Metadata */}
              <div className="text-xs space-y-1 text-slate-300">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Capítulo:</span>
                  <span className="font-medium text-slate-200">
                    {v.anotacao_capitulo || 'Sem anotação (Limpo)'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Posição na Folha:</span>
                  <span className="font-mono text-slate-200">
                    X={v.posicao_estimada_folha_mm.x_mm} Y={v.posicao_estimada_folha_mm.y_mm} mm
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Coluna / Inclinação:</span>
                  <span className="font-mono text-slate-300">
                    {v.coluna} ({v.inclinacao_detectada_graus}°)
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Contraste / Tinta:</span>
                  <span className="font-mono text-slate-300 flex items-center gap-1">
                    p99={v.metricas_tinta.contraste_p99} ({v.metricas_tinta.densidade_tinta_pct}%)
                    {v.falha_tinta_parcial && (
                      <span title="Falha parcial de tinta no original">
                        <AlertTriangle className="w-3 h-3 text-amber-400 inline" />
                      </span>
                    )}
                  </span>
                </div>
              </div>
            </div>

            {/* Action buttons */}
            <div className="mt-3 pt-2.5 border-t border-slate-800/80 grid grid-cols-2 gap-1.5">
              <button
                onClick={() => onLoadSingleVisto(v, false)}
                className="flex items-center justify-center gap-1 px-2 py-1.5 rounded bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold transition"
                title="Carrega esta data na origem padrão (X=50, Y=50)"
              >
                <Download className="w-3 h-3" />
                Usar Data (50,50)
              </button>
              <button
                onClick={() => onLoadSingleVisto(v, true)}
                className="flex items-center justify-center gap-1 px-2 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-medium transition"
                title="Carrega esta data com a posição X,Y estimada da folha original"
              >
                <Crosshair className="w-3 h-3" />
                Data + Pos. Folha
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

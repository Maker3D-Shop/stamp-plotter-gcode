import React, { useState, useRef, useEffect } from 'react';
import {
  Wifi,
  Usb,
  Download,
  Send,
  X,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Package,
  Terminal,
  Play,
  Square,
  Info,
  RefreshCw,
  Globe,
  ExternalLink,
  Copy,
  Check,
} from 'lucide-react';
import { GCodeResult } from '../types';
import {
  BambuLanConfig,
  buildBambuGcode3mf,
  checkLocalBridgeStatus,
  sendToBambuA1ViaLocalBridge,
} from '../bambuSender';

interface DirectSendModalProps {
  isOpen: boolean;
  onClose: () => void;
  result: GCodeResult;
  fileSlug: string;
  customFileName?: string;
  onChangeCustomFileName?: (val: string) => void;
  isDryRun?: boolean;
}

export const DirectSendModal: React.FC<DirectSendModalProps> = ({
  isOpen,
  onClose,
  result,
  fileSlug,
  customFileName,
  onChangeCustomFileName,
}) => {
  const [mode, setMode] = useState<'bambu_lan' | 'bambu_3mf' | 'web_serial'>(
    'bambu_lan'
  );
  const [payloadType, setPayloadType] = useState<'plot' | 'dry_run'>('plot');
  const [copiedCmd, setCopiedCmd] = useState(false);

  // Saved Bambu Lab A1 credentials in localStorage
  const [bambuConfig, setBambuConfig] = useState<BambuLanConfig>(() => {
    try {
      const saved = localStorage.getItem('stamp_plotter_bambu_lan');
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return {
      ip: '192.168.1.150',
      serial: '03919A3A0000000',
      accessCode: '12345678',
      autoStartPrint: true,
    };
  });

  const [status, setStatus] = useState<{
    state: 'idle' | 'sending' | 'success' | 'error';
    message: string;
    details?: string;
  }>({ state: 'idle', message: '' });

  const [bridgeStatus, setBridgeStatus] = useState<{
    checking: boolean;
    online: boolean;
    endpointBase: string;
  }>({ checking: true, online: false, endpointBase: 'http://127.0.0.1:5173' });

  const refreshBridgeStatus = async () => {
    setBridgeStatus((prev) => ({ ...prev, checking: true }));
    const res = await checkLocalBridgeStatus(bambuConfig.bridgeUrl);
    setBridgeStatus({
      checking: false,
      online: res.online,
      endpointBase: res.endpointBase || 'http://127.0.0.1:5173',
    });
  };

  useEffect(() => {
    if (isOpen) {
      refreshBridgeStatus();
    }
  }, [isOpen]);

  // Web Serial state (for Marlin / Klipper / GRBL USB direct streaming)
  const [baudRate, setBaudRate] = useState<number>(115200);
  const [serialConnected, setSerialConnected] = useState<boolean>(false);
  const [serialProgress, setSerialProgress] = useState<{
    sent: number;
    total: number;
  }>({
    sent: 0,
    total: 0,
  });
  const [serialLogs, setSerialLogs] = useState<string[]>([]);
  const serialPortRef = useRef<any>(null);
  const abortSerialRef = useRef<boolean>(false);

  if (!isOpen) return null;

  const activeGcode =
    payloadType === 'plot' ? result.gcode : result.dryRunGcode;
  const activeFilenameBase =
    payloadType === 'plot' ? fileSlug : `dry_run_${fileSlug}`;

  const updateBambuConfig = (patch: Partial<BambuLanConfig>) => {
    setBambuConfig((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem('stamp_plotter_bambu_lan', JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  // 1. Send directly to Bambu Lab A1 via Local Wi-Fi Bridge (FTPS 990 + MQTT 8883)
  const handleSendBambuLan = async () => {
    if (!bambuConfig.ip || !bambuConfig.accessCode) {
      setStatus({
        state: 'error',
        message:
          'Preencha o IP da Bambu Lab A1 e o Código de Acesso (Access Code) da LAN.',
      });
      return;
    }

    setStatus({
      state: 'sending',
      message: `Empacotando ${activeFilenameBase}.gcode.3mf (com hash MD5) e enviando via FTPS 990 + MQTT 8883 para ${bambuConfig.ip}...`,
    });

    try {
      const resp = await sendToBambuA1ViaLocalBridge(
        bambuConfig,
        activeGcode,
        result.segments,
        activeFilenameBase,
        result.stats.estimatedTimeSec
      );
      if (resp.detectedSerial && resp.detectedSerial !== bambuConfig.serial) {
        updateBambuConfig({ serial: resp.detectedSerial });
      }
      if (resp.ok) {
        setStatus({
          state: 'success',
          message: resp.message,
          details: resp.details,
        });
      } else {
        setStatus({
          state: 'error',
          message: resp.message,
          details: resp.details,
        });
      }
    } catch (err: any) {
      setStatus({
        state: 'error',
        message: err?.message || String(err),
      });
    }
  };

  // 2. Download packaged .gcode.3mf for Bambu Studio / Bambu Lab A1 SD Card (100% Web Standalone on GitHub Pages)
  const handleDownload3mf = async (launchBambuStudioProtocol = false) => {
    setStatus({
      state: 'sending',
      message:
        'Gerando pacote .gcode.3mf nativo da Bambu Lab A1 (100% Web no navegador com MD5 e miniatura)...',
    });
    try {
      const blob = await buildBambuGcode3mf(
        activeGcode,
        result.segments,
        activeFilenameBase,
        result.stats.estimatedTimeSec
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${activeFilenameBase}.gcode.3mf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 5000);

      if (launchBambuStudioProtocol) {
        try {
          window.location.href = 'bambustudio://open';
        } catch {
          // ignore if protocol not registered
        }
      }

      setStatus({
        state: 'success',
        message: `Pacote ${activeFilenameBase}.gcode.3mf gerado 100% na Web com sucesso!`,
        details:
          'Este arquivo funciona de forma independente em qualquer computador, celular ou tablet pelo GitHub Pages: basta dar duplo clique para abrir no Bambu Studio (que envia via Bambu Cloud de qualquer lugar) ou salvar direto no cartão microSD da Bambu Lab A1.',
      });
    } catch (err: any) {
      setStatus({
        state: 'error',
        message: `Erro ao gerar .gcode.3mf: ${err?.message || String(err)}`,
      });
    }
  };

  // 3. Web Serial USB Direct Streaming
  const pushSerialLog = (line: string) => {
    setSerialLogs((prev) => [...prev.slice(-80), line]);
  };

  const handleConnectSerial = async () => {
    const nav: any = navigator;
    if (!nav.serial) {
      setStatus({
        state: 'error',
        message:
          'Web Serial API não suportada neste navegador. Use Google Chrome ou Microsoft Edge.',
      });
      return;
    }
    try {
      const port = await nav.serial.requestPort();
      await port.open({ baudRate });
      serialPortRef.current = port;
      setSerialConnected(true);
      pushSerialLog(`[CONECTADO] Porta USB Serial aberta a ${baudRate} bps.`);
      setStatus({
        state: 'success',
        message: `Conectado via USB Serial (${baudRate} bps). Pronto para transmitir G-Code!`,
      });
    } catch (err: any) {
      setStatus({
        state: 'error',
        message: `Não foi possível abrir a porta USB Serial: ${err?.message || String(err)}`,
      });
    }
  };

  const handleDisconnectSerial = async () => {
    abortSerialRef.current = true;
    try {
      if (serialPortRef.current) {
        await serialPortRef.current.close();
        serialPortRef.current = null;
      }
    } catch {
      // ignore
    }
    setSerialConnected(false);
    pushSerialLog('[DESCONECTADO] Porta USB fechada.');
  };

  const handleStreamWebSerial = async () => {
    const port = serialPortRef.current;
    if (!port || !port.writable || !port.readable) {
      setStatus({
        state: 'error',
        message: 'Conecte a porta USB Serial primeiro.',
      });
      return;
    }

    abortSerialRef.current = false;
    const rawLines = activeGcode
      .split(/\r?\n/)
      .map((l) => l.replace(/;.*$/, '').trim())
      .filter((l) => l.length > 0);

    setSerialProgress({ sent: 0, total: rawLines.length });
    setStatus({
      state: 'sending',
      message: `Transmitindo ${rawLines.length} comandos G-Code em tempo real via USB...`,
    });

    const encoder = new TextEncoder();
    const decoder = new TextDecoder();
    const writer = port.writable.getWriter();
    const reader = port.readable.getReader();

    let rxBuffer = '';
    const waitForOk = async () => {
      while (!abortSerialRef.current) {
        if (rxBuffer.toLowerCase().includes('ok')) {
          rxBuffer = '';
          return;
        }
        const { value, done } = await reader.read();
        if (done) break;
        if (value) {
          const chunk = decoder.decode(value, { stream: true });
          rxBuffer += chunk;
        }
      }
    };

    try {
      for (let i = 0; i < rawLines.length; i++) {
        if (abortSerialRef.current) {
          pushSerialLog('[ABORTADO] Transmissão interrompida pelo usuário.');
          break;
        }
        const cmd = rawLines[i];
        await writer.write(encoder.encode(cmd + '\n'));
        if (i % 25 === 0 || i === rawLines.length - 1) {
          pushSerialLog(`> ${cmd}`);
        }
        await Promise.race([
          waitForOk(),
          new Promise((r) => setTimeout(r, 40)),
        ]);
        setSerialProgress({ sent: i + 1, total: rawLines.length });
      }

      if (!abortSerialRef.current) {
        setStatus({
          state: 'success',
          message: `Plotagem concluída! ${rawLines.length} comandos enviados com sucesso.`,
        });
      }
    } catch (err: any) {
      setStatus({
        state: 'error',
        message: `Falha durante transmissão USB: ${err?.message || String(err)}`,
      });
    } finally {
      writer.releaseLock();
      reader.releaseLock();
    }
  };

  const curlFtpCommand = `curl.exe --ftp-ssl --insecure --user "bblp:${bambuConfig.accessCode}" -T "${activeFilenameBase}.gcode.3mf" "ftps://${bambuConfig.ip}:990/${activeFilenameBase}.gcode.3mf"`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-2xl w-full shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-5 py-4 bg-slate-950 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-sky-500/20 border border-sky-500/40 flex items-center justify-center text-sky-400">
              <Send className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">
                Enviar para a Bambu Lab A1 (G-Code Atualizado Automaticamente!)
              </h2>
              <p className="text-xs text-slate-400">
                Envio direto via Wi-Fi LAN (FTPS + Auto-Start MQTT MD5) ou Modo Web 100% Independente no GitHub Pages
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Payload Selector: Plotagem Completa vs Dry Run + Renomear Arquivo */}
        <div className="px-5 pt-3.5 pb-3 bg-slate-900/60 border-b border-slate-800 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-300">
              O que deseja enviar agora?
            </span>
            <div className="flex gap-2">
              <button
                onClick={() => setPayloadType('plot')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold border transition ${
                  payloadType === 'plot'
                    ? 'bg-indigo-600 text-white border-indigo-500'
                    : 'bg-slate-950 text-slate-400 border-slate-800'
                }`}
              >
                Plotagem Completa ({result.stats.totalStrokes} traços)
              </button>
              <button
                onClick={() => setPayloadType('dry_run')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold border transition ${
                  payloadType === 'dry_run'
                    ? 'bg-amber-600 text-white border-amber-500'
                    : 'bg-slate-950 text-slate-400 border-slate-800'
                }`}
              >
                Dry Run / Enquadramento (Caneta Alta)
              </button>
            </div>
          </div>

          {onChangeCustomFileName && (
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-semibold text-slate-400 whitespace-nowrap">
                Nome do Arquivo:
              </span>
              <input
                type="text"
                value={customFileName || ''}
                onChange={(e) => onChangeCustomFileName(e.target.value)}
                placeholder={fileSlug}
                className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-xs font-mono text-white"
              />
              <span className="text-[11px] font-mono text-emerald-400">
                {activeFilenameBase}.gcode.3mf
              </span>
            </div>
          )}
        </div>

        {/* Mode Tabs */}
        <div className="grid grid-cols-3 gap-1.5 p-3 bg-slate-950/60 border-b border-slate-800">
          <button
            onClick={() => {
              setMode('bambu_lan');
              setStatus({ state: 'idle', message: '' });
            }}
            className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold border transition ${
              mode === 'bambu_lan'
                ? 'bg-sky-500/20 text-sky-300 border-sky-500/40 shadow'
                : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
            }`}
          >
            <Wifi className="w-3.5 h-3.5" />
            1. Wi-Fi LAN Direto
          </button>

          <button
            onClick={() => {
              setMode('bambu_3mf');
              setStatus({ state: 'idle', message: '' });
            }}
            className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold border transition ${
              mode === 'bambu_3mf'
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 shadow'
                : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            2. Modo Web 100% Online (GitHub)
          </button>

          <button
            onClick={() => {
              setMode('web_serial');
              setStatus({ state: 'idle', message: '' });
            }}
            className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold border transition ${
              mode === 'web_serial'
                ? 'bg-purple-500/20 text-purple-300 border-purple-500/40 shadow'
                : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
            }`}
          >
            <Usb className="w-3.5 h-3.5" />
            3. USB Direto (Web Serial)
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {mode === 'bambu_lan' && (
            <div className="space-y-4">
              <div className="bg-sky-950/30 border border-sky-500/30 rounded-xl p-3.5 text-xs text-sky-200 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold flex items-center gap-1.5 text-sky-300">
                    <Info className="w-4 h-4 shrink-0" />
                    Envio Wi-Fi FTPS (990) + Auto-Start MQTT (8883 com MD5 + Auto-SN)
                  </div>

                  <div className="flex items-center gap-1.5">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-semibold flex items-center gap-1 border ${
                        bridgeStatus.checking
                          ? 'bg-slate-800 text-slate-300 border-slate-700'
                          : bridgeStatus.online
                            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                            : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                      }`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full ${
                          bridgeStatus.checking
                            ? 'bg-slate-400 animate-pulse'
                            : bridgeStatus.online
                              ? 'bg-emerald-400'
                              : 'bg-amber-400'
                        }`}
                      />
                      {bridgeStatus.checking
                        ? 'Verificando Ponte...'
                        : bridgeStatus.online
                          ? 'Ponte Local: CONECTADA'
                          : 'Modo Web Standalone'}
                    </span>
                    <button
                      type="button"
                      onClick={refreshBridgeStatus}
                      className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700"
                      title="Recarregar status da Ponte Local Wi-Fi"
                    >
                      <RefreshCw className="w-3 h-3" />
                    </button>
                  </div>
                </div>
                <p className="text-slate-300 leading-relaxed">
                  <strong>Por que antes salvava no SD e não iniciava sozinho?</strong>{' '}
                  Corrigimos o pacote MQTT para enviar o hash <strong>MD5 real</strong> do arquivo e detectar o <strong>Número de Série (SN) automaticamente</strong>!{' '}
                  <em>Nota do firmware Bambu Lab A1:</em> para a impressora aceitar o comando de Play remoto pelo Wi-Fi local, verifique no menu da tela da A1 (<strong>Configurações → WLAN → Modo Somente LAN / LAN Only Mode</strong>). Se ela estiver no Modo Nuvem padrão, ela recebe o arquivo no Cartão SD normalmente, mas exige que você toque em Imprimir na tela ou envie pelo Bambu Studio.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    IP da Bambu Lab A1 (Wi-Fi)
                  </label>
                  <input
                    type="text"
                    placeholder="192.168.1.150"
                    value={bambuConfig.ip}
                    onChange={(e) => updateBambuConfig({ ip: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs font-mono text-white"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Access Code LAN (8 dígitos)
                  </label>
                  <input
                    type="text"
                    placeholder="12345678"
                    value={bambuConfig.accessCode}
                    onChange={(e) =>
                      updateBambuConfig({ accessCode: e.target.value })
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs font-mono text-white"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Número de Série (Auto-Detectado)
                  </label>
                  <input
                    type="text"
                    placeholder="03919A3A..."
                    value={bambuConfig.serial}
                    onChange={(e) =>
                      updateBambuConfig({ serial: e.target.value })
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs font-mono text-white"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer bg-slate-950/60 border border-slate-800 rounded-lg p-3">
                <input
                  type="checkbox"
                  checked={bambuConfig.autoStartPrint}
                  onChange={(e) =>
                    updateBambuConfig({ autoStartPrint: e.target.checked })
                  }
                  className="accent-sky-500 w-4 h-4"
                />
                <div>
                  <span className="font-semibold block">
                    Iniciar plotagem automaticamente após enviar (MQTT <code>project_file</code> com MD5 verificado)
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Envia o pacote <code>.gcode.3mf</code> via FTPS 990 e dispara o início imediato com nivelamento e calibração de bico desativados para proteger a caneta.
                  </span>
                </div>
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  onClick={handleSendBambuLan}
                  disabled={status.state === 'sending'}
                  className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-bold shadow-lg transition"
                >
                  {status.state === 'sending' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                  Enviar via Wi-Fi LAN ({bambuConfig.ip})
                </button>

                <button
                  onClick={() => handleDownload3mf(false)}
                  className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/40 text-xs font-bold transition"
                >
                  <Download className="w-4 h-4" />
                  Modo Web Direto (.gcode.3mf)
                </button>
              </div>
            </div>
          )}

          {mode === 'bambu_3mf' && (
            <div className="space-y-4">
              <div className="bg-emerald-950/30 border border-emerald-500/30 rounded-xl p-3.5 text-xs text-emerald-200 space-y-2">
                <div className="font-bold flex items-center gap-1.5 text-emerald-300">
                  <Globe className="w-4 h-4 shrink-0" />
                  Modo Web 100% Independente no GitHub Pages (Funciona em Qualquer PC / Celular!)
                </div>
                <p className="text-slate-300 leading-relaxed">
                  O site no <strong>GitHub Pages</strong> empacota todo o container oficial{' '}
                  <code>.gcode.3mf</code> (com <code>Metadata/plate_1.gcode</code>, hash{' '}
                  <code>MD5</code>, <code>slice_info.config</code> da A1 e miniatura{' '}
                  <code>plate_1.png</code>) <strong>100% dentro do navegador</strong>, sem depender de nenhum servidor local!
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  onClick={() => handleDownload3mf(false)}
                  className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-lg transition"
                >
                  <Download className="w-4 h-4" />
                  Baixar {activeFilenameBase}.gcode.3mf
                </button>

                <button
                  onClick={() => handleDownload3mf(true)}
                  className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-lg transition"
                  title="Baixa o pacote .gcode.3mf e aciona o Bambu Studio instalado para enviar via Bambu Cloud"
                >
                  <ExternalLink className="w-4 h-4" />
                  Baixar + Abrir Bambu Studio
                </button>
              </div>

              {/* One-liner native curl FTPS command for any OS without needing npm run dev */}
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-slate-300">
                    Envio Direto via Terminal Nativo (Windows / Mac / Linux sem precisar do Node):
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(curlFtpCommand);
                      setCopiedCmd(true);
                      setTimeout(() => setCopiedCmd(false), 2000);
                    }}
                    className="flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px] text-sky-300 border border-slate-700"
                  >
                    {copiedCmd ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-400" />
                        Copiado!
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        Copiar Comando FTPS
                      </>
                    )}
                  </button>
                </div>
                <code className="block text-[10px] font-mono text-slate-400 bg-slate-900 p-2 rounded border border-slate-800 break-all">
                  {curlFtpCommand}
                </code>
              </div>
            </div>
          )}

          {mode === 'web_serial' && (
            <div className="space-y-4">
              <div className="bg-purple-950/30 border border-purple-500/30 rounded-xl p-3.5 text-xs text-purple-200 space-y-1">
                <div className="font-bold flex items-center gap-1.5 text-purple-300">
                  <Terminal className="w-4 h-4 shrink-0" />
                  Transmissão USB Direta do Navegador (100% Web no GitHub Pages)
                </div>
                <p className="text-slate-300">
                  Conecta direto via cabo USB no Google Chrome / Edge usando a Web Serial API, sem instalar nada no computador.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={baudRate}
                  onChange={(e) => setBaudRate(Number(e.target.value))}
                  disabled={serialConnected}
                  className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs font-mono text-white"
                >
                  <option value={115200}>115200 bps (GRBL / Marlin)</option>
                  <option value={250000}>250000 bps (Marlin / Klipper)</option>
                  <option value={9600}>9600 bps</option>
                </select>

                {!serialConnected ? (
                  <button
                    onClick={handleConnectSerial}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold transition"
                  >
                    <Usb className="w-3.5 h-3.5" />
                    Conectar Porta USB (COM)
                  </button>
                ) : (
                  <>
                    <button
                      onClick={handleStreamWebSerial}
                      disabled={status.state === 'sending'}
                      className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition"
                    >
                      <Play className="w-3.5 h-3.5" />
                      Iniciar Plotagem USB
                    </button>
                    <button
                      onClick={handleDisconnectSerial}
                      className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-red-600/20 hover:bg-red-600/30 text-red-300 border border-red-500/40 text-xs font-semibold"
                    >
                      <Square className="w-3.5 h-3.5" />
                      Desconectar
                    </button>
                  </>
                )}
              </div>

              {serialProgress.total > 0 && (
                <div className="space-y-1">
                  <div className="flex justify-between text-xs font-mono text-slate-400">
                    <span>Progresso USB:</span>
                    <span>
                      {serialProgress.sent} / {serialProgress.total} linhas (
                      {Math.round(
                        (serialProgress.sent / serialProgress.total) * 100
                      )}
                      %)
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
                    <div
                      className="h-full bg-purple-500 transition-all"
                      style={{
                        width: `${(serialProgress.sent / serialProgress.total) * 100}%`,
                      }}
                    />
                  </div>
                </div>
              )}

              {serialLogs.length > 0 && (
                <div className="bg-slate-950 border border-slate-800 rounded-lg p-2.5 h-28 overflow-y-auto font-mono text-[11px] text-slate-300 space-y-0.5">
                  {serialLogs.map((l, idx) => (
                    <div key={idx}>{l}</div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Status Feedback Box */}
          {status.state !== 'idle' && (
            <div
              className={`rounded-xl border p-3.5 text-xs flex items-start gap-2.5 ${
                status.state === 'success'
                  ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-200'
                  : status.state === 'error'
                    ? 'bg-red-950/40 border-red-500/40 text-red-200'
                    : 'bg-sky-950/40 border-sky-500/40 text-sky-200'
              }`}
            >
              {status.state === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              ) : status.state === 'error' ? (
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              ) : (
                <Loader2 className="w-4 h-4 text-sky-400 animate-spin shrink-0 mt-0.5" />
              )}
              <div className="space-y-1">
                <div className="font-semibold">{status.message}</div>
                {status.details && (
                  <div className="text-[11px] opacity-90 font-mono whitespace-pre-wrap">
                    {status.details}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

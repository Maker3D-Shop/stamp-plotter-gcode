import JSZip from 'jszip';
import SparkMD5 from 'spark-md5';
import { GCodeSegment } from './types';

/**
 * Renders a 512x512 PNG preview of the toolpath for Bambu Lab A1 touchscreen / Bambu Studio plate thumbnail
 */
async function renderPlateThumbnailBlob(
  segments: GCodeSegment[],
  bedWidthMm = 256,
  bedHeightMm = 256
): Promise<Blob | null> {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 512, 512);

    // Find bounding box of G1 segments to center thumbnail nicely
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    for (const seg of segments) {
      if (seg.type !== 'G1') continue;
      minX = Math.min(minX, seg.from.x, seg.to.x);
      minY = Math.min(minY, seg.from.y, seg.to.y);
      maxX = Math.max(maxX, seg.from.x, seg.to.x);
      maxY = Math.max(maxY, seg.from.y, seg.to.y);
    }
    if (!isFinite(minX)) {
      minX = 0;
      minY = 0;
      maxX = bedWidthMm;
      maxY = bedHeightMm;
    }

    const spanX = Math.max(20, maxX - minX + 10);
    const spanY = Math.max(20, maxY - minY + 10);
    const scale = Math.min(440 / spanX, 440 / spanY);
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;

    const toX = (x: number) => 256 + (x - cx) * scale;
    const toY = (y: number) => 256 - (y - cy) * scale;

    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (const seg of segments) {
      if (seg.type !== 'G1') continue;
      ctx.moveTo(toX(seg.from.x), toY(seg.from.y));
      ctx.lineTo(toX(seg.to.x), toY(seg.to.y));
    }
    ctx.stroke();

    return await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/png')
    );
  } catch {
    return null;
  }
}

/**
 * Generates a valid Bambu Lab `.gcode.3mf` container ready for:
 * 1) Direct Wi-Fi LAN upload (FTPS port 990 + MQTT port 8883 `project_file` command)
 * 2) Direct microSD card execution on the Bambu Lab A1 touchscreen
 * 3) Opening in Bambu Studio
 */
export async function buildBambuGcode3mf(
  gcode: string,
  segments: GCodeSegment[],
  projectName: string,
  estimatedTimeSec: number
): Promise<Blob> {
  const zip = new JSZip();

  // [Content_Types].xml
  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Default Extension="gcode" ContentType="text/x.gcode"/>
  <Default Extension="json" ContentType="application/json"/>
  <Default Extension="config" ContentType="text/xml"/>
  <Default Extension="md5" ContentType="text/plain"/>
</Types>`;

  // _rels/.rels
  const relsXml = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>
  <Relationship Target="/Metadata/plate_1.png" Id="rel-2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/thumbnail"/>
</Relationships>`;

  // Minimal valid 3D/3dmodel.model
  const modelXml = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021">
  <metadata name="Application">BambuStudio-01.09.05.51</metadata>
  <metadata name="Title">${projectName}</metadata>
  <resources>
  </resources>
  <build>
  </build>
</model>`;

  // Ensure Bambu header + config block are present at top of plate_1.gcode so A1 firmware accepts auto-start
  const predSec = Math.max(5, Math.ceil(estimatedTimeSec));
  const bambuHeader = [
    '; HEADER_BLOCK_START',
    '; BambuStudio 01.09.05.51',
    `; model printing time: ${predSec}s; total estimated time: ${predSec}s`,
    '; total layer number: 1',
    '; filament_diameter: 1.75',
    '; max_z_height: 12.00',
    '; HEADER_BLOCK_END',
    '',
    '; CONFIG_BLOCK_START',
    '; printer_model = Bambu Lab A1',
    '; nozzle_diameter = 0.4',
    '; filament_type = PLA',
    '; filament_ids = GFL99',
    '; curr_bed_type = Textured PEI Plate',
    '; CONFIG_BLOCK_END',
    '',
  ].join('\n');

  const plateGcode = bambuHeader + gcode;
  const gcodeMd5 = SparkMD5.hash(plateGcode);

  const sliceInfoConfig = `<?xml version="1.0" encoding="UTF-8"?>
<config>
  <header>
    <header_item key="X-BBL-Client-Type" value="slicer"/>
    <header_item key="X-BBL-Client-Version" value="01.09.05.51"/>
  </header>
  <plate>
    <metadata key="index" value="1"/>
    <metadata key="printer_model_id" value="N2S"/>
    <metadata key="nozzle_diameters" value="0.4"/>
    <metadata key="gcode_file" value="Metadata/plate_1.gcode"/>
    <metadata key="thumbnail_file" value="Metadata/plate_1.png"/>
    <metadata key="prediction" value="${predSec}"/>
    <metadata key="weight" value="0.01"/>
    <metadata key="outside" value="false"/>
    <metadata key="support_used" value="false"/>
    <filament id="1" tray_info_idx="GFL99" type="PLA" color="#38BDF8" used_m="0.01" used_g="0.01"/>
  </plate>
</config>`;

  zip.file('[Content_Types].xml', contentTypesXml);
  zip.file('_rels/.rels', relsXml);
  zip.file('3D/3dmodel.model', modelXml);
  zip.file('Metadata/plate_1.gcode', plateGcode);
  zip.file('Metadata/plate_1.gcode.md5', gcodeMd5);
  zip.file('Metadata/slice_info.config', sliceInfoConfig);

  const thumbBlob = await renderPlateThumbnailBlob(segments);
  if (thumbBlob) {
    zip.file('Metadata/plate_1.png', thumbBlob);
  }

  return await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}

export interface BambuLanConfig {
  ip: string;
  serial: string;
  accessCode: string;
  autoStartPrint: boolean;
  bridgeUrl?: string;
}

export interface BambuSendResponse {
  ok: boolean;
  step: string;
  message: string;
  details?: string;
  detectedSerial?: string;
}

/**
 * Checks if the local Node/Vite Bambu Lab A1 bridge is reachable (either relative `/api/bambu/ping` or `http://127.0.0.1:5173/api/bambu/ping`)
 */
export async function checkLocalBridgeStatus(customBridgeUrl?: string): Promise<{
  online: boolean;
  endpointBase: string;
}> {
  const candidates = [
    customBridgeUrl?.replace(/\/+$/, ''),
    window.location.hostname === '127.0.0.1' ||
    window.location.hostname === 'localhost'
      ? ''
      : 'http://127.0.0.1:5173',
    'http://127.0.0.1:5173',
    'http://localhost:5173',
  ].filter((v): v is string => v !== undefined);

  for (const base of candidates) {
    try {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 1500);
      const res = await fetch(`${base}/api/bambu/ping`, {
        method: 'GET',
        signal: controller.signal,
      });
      clearTimeout(t);
      if (res.ok) {
        const data = await res.json();
        if (data && data.ok) {
          return { online: true, endpointBase: base };
        }
      }
    } catch {
      // try next candidate
    }
  }

  return { online: false, endpointBase: 'http://127.0.0.1:5173' };
}

/**
 * Calls the local Node/Vite middleware `/api/bambu/send` which connects via FTPS (port 990) + MQTT over TLS (port 8883)
 * directly to the Bambu Lab A1 on the local Wi-Fi network.
 */
export async function sendToBambuA1ViaLocalBridge(
  config: BambuLanConfig,
  gcode: string,
  segments: GCodeSegment[],
  filenameBase: string,
  estimatedTimeSec: number
): Promise<BambuSendResponse> {
  const blob3mf = await buildBambuGcode3mf(
    gcode,
    segments,
    filenameBase,
    estimatedTimeSec
  );
  const arrayBuf = await blob3mf.arrayBuffer();
  const md5_3mf = SparkMD5.ArrayBuffer.hash(arrayBuf).toUpperCase();
  const bytes = new Uint8Array(arrayBuf);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64_3mf = btoa(binary);

  const bridgeCheck = await checkLocalBridgeStatus(config.bridgeUrl);
  if (!bridgeCheck.online) {
    throw new Error(
      'A Ponte Local Wi-Fi (http://127.0.0.1:5173) não está aberta neste momento. Você pode usar o botão "Modo Web Direto (GitHub Pages -> Bambu Studio / SD)" logo ao lado para plotar sem precisar do terminal!'
    );
  }

  const res = await fetch(`${bridgeCheck.endpointBase}/api/bambu/send`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ip: config.ip.trim(),
      serial: config.serial.trim(),
      accessCode: config.accessCode.trim(),
      autoStartPrint: config.autoStartPrint,
      filename: `${filenameBase}.gcode.3mf`,
      rawGcodeFilename: `${filenameBase}.gcode`,
      rawGcode: gcode,
      base64_3mf,
      md5_3mf,
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(
      `Erro HTTP ${res.status} na Ponte Local Wi-Fi: ${text.slice(0, 180)}`
    );
  }

  return (await res.json()) as BambuSendResponse;
}

import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { Client as FtpClient } from 'basic-ftp';
import mqtt from 'mqtt';
import { Readable } from 'stream';

/**
 * Vite local middleware plugin to send `.gcode.3mf` and `.gcode` directly to a Bambu Lab A1 over Wi-Fi LAN:
 * 1) Uploads the `.gcode.3mf` (and `.gcode`) via implicit FTPS (port 990, user `bblp`, pass `<AccessCode>`)
 * 2) Optionally triggers the print job via local MQTT over TLS (port 8883, topic `device/<Serial>/request`)
 *    with bed_leveling=false, flow_cali=false, vibration_cali=false, layer_inspect=false so the pen is protected.
 */
function bambuLanBridgePlugin(): Plugin {
  return {
    name: 'bambu-lan-bridge',
    configureServer(server) {
      // Status ping endpoint so both localhost and GitHub Pages can detect when the local bridge is online
      server.middlewares.use('/api/bambu/ping', (req, res) => {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
        res.setHeader('Access-Control-Allow-Private-Network', 'true');
        if (req.method === 'OPTIONS') {
          res.statusCode = 204;
          res.end();
          return;
        }
        res.setHeader('Content-Type', 'application/json');
        res.statusCode = 200;
        res.end(JSON.stringify({ ok: true, bridge: 'StampPlotter Local Bambu A1 Bridge v1.0' }));
      });

      server.middlewares.use('/api/bambu/send', (req, res) => {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
        res.setHeader('Access-Control-Allow-Private-Network', 'true');

        if (req.method === 'OPTIONS') {
          res.statusCode = 204;
          res.end();
          return;
        }

        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ ok: false, message: 'Method Not Allowed' }));
          return;
        }

        let body = '';
        req.on('data', (chunk) => {
          body += chunk;
        });

        req.on('end', async () => {
          res.setHeader('Content-Type', 'application/json');
          try {
            const payload = JSON.parse(body);
            const {
              ip,
              serial,
              accessCode,
              autoStartPrint,
              filename,
              rawGcodeFilename,
              rawGcode,
              base64_3mf,
            } = payload;

            if (!ip || !accessCode || !base64_3mf) {
              res.statusCode = 400;
              res.end(
                JSON.stringify({
                  ok: false,
                  step: 'validation',
                  message: 'IP, Access Code e payload .gcode.3mf são obrigatórios.',
                })
              );
              return;
            }

            // 1. FTPS Upload to Bambu Lab A1 (Implicit TLS on port 990)
            const ftp = new FtpClient(20000);
            let uploadedPaths: string[] = [];
            try {
              await ftp.access({
                host: ip,
                port: 990,
                user: 'bblp',
                password: accessCode,
                secure: 'implicit',
                secureOptions: {
                  rejectUnauthorized: false,
                  minVersion: 'TLSv1.2',
                },
              });

              const buffer3mf = Buffer.from(base64_3mf, 'base64');
              // Upload to root `/` (visible in SD Card -> Arquivos on A1 touchscreen)
              await ftp.uploadFrom(Readable.from(buffer3mf), `/${filename}`);
              uploadedPaths.push(`/${filename}`);

              // Also upload to `/cache/${filename}` (where Bambu Studio & A1 MQTT `project_file` look by default)
              try {
                await ftp.uploadFrom(Readable.from(buffer3mf), `/cache/${filename}`);
                uploadedPaths.push(`/cache/${filename}`);
              } catch {
                // ignore if /cache folder does not exist on this SD card
              }

              if (rawGcode && rawGcodeFilename) {
                const bufferGcode = Buffer.from(rawGcode, 'utf-8');
                try {
                  await ftp.uploadFrom(Readable.from(bufferGcode), `/${rawGcodeFilename}`);
                  uploadedPaths.push(`/${rawGcodeFilename}`);
                } catch {
                  // ignore
                }
              }
            } finally {
              ftp.close();
            }

            // 2. If autoStartPrint is false, finish after FTPS upload
            if (!autoStartPrint) {
              res.statusCode = 200;
              res.end(
                JSON.stringify({
                  ok: true,
                  step: 'ftps_upload',
                  message: `Upload Wi-Fi FTPS concluído com sucesso! Arquivo ${filename} já está salvo no microSD da sua Bambu Lab A1 (${ip}).`,
                  details: `Salvo em: ${uploadedPaths.join(', ')}\nNa tela touch da Bambu Lab A1, toque em "Imprimir Arquivos -> Cartão SD" e selecione ${filename} para iniciar!`,
                })
              );
              return;
            }

            // 3. Trigger print job via MQTT over TLS (port 8883)
            // Note: If the Bambu Lab A1 is in Cloud Mode (without "LAN Only Mode" or "Developer Mode" enabled),
            // FTPS upload (step 1) succeeds 100%, while MQTT port 8883 may time out or reject remote start.
            try {
              await new Promise<void>((resolve, reject) => {
                const client = mqtt.connect({
                  protocol: 'mqtts',
                  host: ip,
                  port: 8883,
                  username: 'bblp',
                  password: accessCode,
                  clientId: `StampPlotter_${Math.random().toString(16).slice(2, 10)}`,
                  rejectUnauthorized: false,
                  protocolVersion: 4,
                  connectTimeout: 8000,
                  reconnectPeriod: 0,
                  minVersion: 'TLSv1.2',
                } as any);

                const timer = setTimeout(() => {
                  try {
                    client.end(true);
                  } catch {
                    // ignore
                  }
                  reject(
                    new Error(
                      'Porta MQTT 8883 não respondeu ao comando de auto-start (Modo Cloud ativo ou SN diferente).'
                    )
                  );
                }, 8500);

                client.on('connect', () => {
                  const seq = String(Date.now());
                  // Send project_file command compatible with Bambu Lab A1 firmware
                  const commandPayload = {
                    print: {
                      sequence_id: seq,
                      command: 'project_file',
                      param: 'Metadata/plate_1.gcode',
                      project_id: '0',
                      profile_id: '0',
                      task_id: '0',
                      subtask_id: '0',
                      subtask_name: filename.replace(/\.gcode\.3mf$/i, ''),
                      file: '',
                      url: uploadedPaths.includes(`/cache/${filename}`)
                        ? `file:///sdcard/cache/${filename}`
                        : `ftp://${filename}`,
                      md5: '',
                      timelapse: false,
                      bed_type: 'auto',
                      bed_levelling: false,
                      flow_cali: false,
                      vibration_cali: false,
                      layer_inspect: false,
                      ams_mapping: [],
                      use_ams: false,
                    },
                  };

                  client.publish(
                    `device/${serial}/request`,
                    JSON.stringify(commandPayload),
                    { qos: 0 },
                    (err) => {
                      clearTimeout(timer);
                      setTimeout(() => {
                        try {
                          client.end();
                        } catch {
                          // ignore
                        }
                        if (err) reject(err);
                        else resolve();
                      }, 300);
                    }
                  );
                });

                client.on('error', (err) => {
                  clearTimeout(timer);
                  try {
                    client.end(true);
                  } catch {
                    // ignore
                  }
                  reject(err);
                });
              });

              res.statusCode = 200;
              res.end(
                JSON.stringify({
                  ok: true,
                  step: 'mqtt_start',
                  message: `Enviado via Wi-Fi e Plotagem Iniciada na Bambu Lab A1 (${ip})!`,
                  details: `Arquivo enviado via FTPS 990 (${uploadedPaths.join(', ')}) + Comando MQTT project_file disparado para device/${serial}/request.`,
                })
              );
            } catch (mqttErr: any) {
              // FTPS SUCCEEDED! Inform the user that the file is ALREADY on the printer's SD card!
              res.statusCode = 200;
              res.end(
                JSON.stringify({
                  ok: true,
                  step: 'ftps_upload_mqtt_skipped',
                  message: `Arquivo ${filename} ENVIADO COM SUCESSO para o Cartão SD da Bambu Lab A1 (${ip}) via Wi-Fi!`,
                  details: `✔ Upload FTPS (porta 990) 100% concluído em: ${uploadedPaths.join(', ')}\nℹ O disparo automático MQTT (porta 8883) retornou: "${mqttErr?.message || String(mqttErr)}".\n👉 Na tela touch da sua Bambu Lab A1, basta tocar em "Imprimir Arquivos -> Cartão SD" e selecionar "${filename}" (ou ative "LAN Only Mode" nas configurações WLAN da A1 se quiser que ela dê Play sozinha pelo PC).`,
                })
              );
            }
          } catch (err: any) {
            res.statusCode = 200;
            res.end(
              JSON.stringify({
                ok: false,
                step: 'connection',
                message: `Não foi possível conectar à Bambu Lab A1: ${err?.message || String(err)}`,
                details:
                  'Verifique se a Bambu Lab A1 está ligada na mesma rede Wi-Fi, se o IP e o Access Code de 8 dígitos estão corretos, ou utilize a aba "2. Pacote .gcode.3mf (A1)".',
              })
            );
          }
        });
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), bambuLanBridgePlugin()],
});

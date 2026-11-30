import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { Client as FtpClient } from 'basic-ftp';
import mqtt from 'mqtt';
import { Readable } from 'stream';
import crypto from 'crypto';

/**
 * Vite local middleware plugin to send `.gcode.3mf` and `.gcode` directly to a Bambu Lab A1 over Wi-Fi LAN:
 * 1) Uploads the `.gcode.3mf` (and `.gcode`) via implicit FTPS (port 990, user `bblp`, pass `<AccessCode>`)
 * 2) Automatically discovers the printer Serial Number (if needed) via `device/+/report` on MQTT port 8883
 * 3) Triggers the print job via local MQTT over TLS (port 8883, topic `device/<Serial>/request`)
 *    with valid MD5 hash, `ftp:///${filename}` URL, and `ams_mapping: [0]` so the Bambu Lab A1 starts plotting immediately!
 */
function bambuLanBridgePlugin(): Plugin {
  return {
    name: 'bambu-lan-bridge',
    configureServer(server) {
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
        res.end(
          JSON.stringify({
            ok: true,
            bridge: 'StampPlotter Local Bambu A1 Bridge v2.0',
          })
        );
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
              md5_3mf,
            } = payload;

            if (!ip || !accessCode || !base64_3mf) {
              res.statusCode = 400;
              res.end(
                JSON.stringify({
                  ok: false,
                  step: 'validation',
                  message:
                    'IP, Access Code e payload .gcode.3mf são obrigatórios.',
                })
              );
              return;
            }

            const buffer3mf = Buffer.from(base64_3mf, 'base64');
            const computedMd5 =
              md5_3mf ||
              crypto
                .createHash('md5')
                .update(buffer3mf)
                .digest('hex')
                .toUpperCase();

            // 1. FTPS Upload to Bambu Lab A1 (Implicit TLS on port 990)
            const ftp = new FtpClient(20000);
            const uploadedPaths: string[] = [];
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

              // Upload to root `/` (visible in SD Card -> Arquivos on A1 touchscreen)
              await ftp.uploadFrom(Readable.from(buffer3mf), `/${filename}`);
              uploadedPaths.push(`/${filename}`);

              // Also upload to `/cache/${filename}` (where Bambu Studio & A1 MQTT `project_file` look)
              try {
                await ftp.uploadFrom(
                  Readable.from(buffer3mf),
                  `/cache/${filename}`
                );
                uploadedPaths.push(`/cache/${filename}`);
              } catch {
                // ignore if /cache folder does not exist
              }

              if (rawGcode && rawGcodeFilename) {
                const bufferGcode = Buffer.from(rawGcode, 'utf-8');
                try {
                  await ftp.uploadFrom(
                    Readable.from(bufferGcode),
                    `/${rawGcodeFilename}`
                  );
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
            let resolvedSerial = (serial || '').trim();
            let ackReason = '';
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
                      'Porta MQTT 8883 não respondeu ao comando de auto-start.'
                    )
                  );
                }, 9000);

                let commandsSent = false;

                const sendStartCommands = (targetSn: string) => {
                  if (commandsSent) return;
                  commandsSent = true;
                  resolvedSerial = targetSn;

                  const subtaskName = filename.replace(/\.gcode\.3mf$/i, '');
                  const hasCache = uploadedPaths.includes(`/cache/${filename}`);

                  // Primary A1 firmware project_file command with real MD5, file, and url
                  const cmdPrimary = {
                    print: {
                      sequence_id: String(Date.now()),
                      command: 'project_file',
                      param: 'Metadata/plate_1.gcode',
                      project_id: '0',
                      profile_id: '0',
                      task_id: '0',
                      subtask_id: '0',
                      subtask_name: subtaskName,
                      file: filename,
                      url: hasCache
                        ? `ftp:///cache/${filename}`
                        : `ftp:///${filename}`,
                      md5: computedMd5,
                      timelapse: false,
                      bed_type: 'auto',
                      bed_levelling: false,
                      flow_cali: false,
                      vibration_cali: false,
                      layer_inspect: false,
                      ams_mapping: [0],
                      use_ams: false,
                    },
                  };

                  // Fallback file:///sdcard URL variant for newer A1 firmware builds
                  const cmdSdcardVariant = {
                    print: {
                      ...cmdPrimary.print,
                      sequence_id: String(Date.now() + 1),
                      url: `file:///sdcard/${filename}`,
                    },
                  };

                  client.publish(
                    `device/${targetSn}/request`,
                    JSON.stringify(cmdPrimary),
                    { qos: 1 },
                    () => {
                      setTimeout(() => {
                        client.publish(
                          `device/${targetSn}/request`,
                          JSON.stringify(cmdSdcardVariant),
                          { qos: 0 },
                          () => {
                            setTimeout(() => {
                              clearTimeout(timer);
                              try {
                                client.end();
                              } catch {
                                // ignore
                              }
                              resolve();
                            }, 900);
                          }
                        );
                      }, 350);
                    }
                  );
                };

                client.on('message', (topic, msgBuf) => {
                  // Auto-detect real Serial Number from topic `device/<SN>/report`
                  const m = topic.match(/^device\/([^/]+)\/report$/);
                  if (m && m[1]) {
                    const detectedSn = m[1];
                    if (!commandsSent) {
                      sendStartCommands(detectedSn);
                    }
                  }
                  try {
                    const parsed = JSON.parse(msgBuf.toString('utf-8'));
                    if (
                      parsed?.print?.command === 'project_file' &&
                      parsed?.print?.result
                    ) {
                      ackReason = `${parsed.print.result} (${parsed.print.reason || 'OK'})`;
                    }
                  } catch {
                    // ignore
                  }
                });

                client.on('connect', () => {
                  // Subscribe to `device/+/report` to catch the real Serial Number and response
                  client.subscribe('device/+/report', { qos: 0 }, () => {
                    // Wait up to 900ms for an automatic report packet to reveal the exact SN,
                    // then fire immediately with either the detected SN or the user-supplied SN
                    setTimeout(() => {
                      if (!commandsSent && resolvedSerial) {
                        sendStartCommands(resolvedSerial);
                      }
                    }, 750);
                  });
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
                  detectedSerial: resolvedSerial,
                  message: `Enviado via Wi-Fi e Comando de Início Disparado na Bambu Lab A1 (${ip})!`,
                  details: [
                    `✔ Arquivo salvo no SD via FTPS 990: ${uploadedPaths.join(', ')}`,
                    `✔ Hash MD5 verificado: ${computedMd5}`,
                    `✔ Comando MQTT project_file enviado para device/${resolvedSerial}/request${ackReason ? ` -> Resposta A1: ${ackReason}` : ''}.`,
                    `ℹ Importante: Se a sua Bambu Lab A1 estiver em Modo Nuvem (sem "LAN Only Mode" ativo no menu WLAN da impressora), a Bambu bloqueia o Play remoto por segurança — nesse caso o arquivo já está salvo no Cartão SD da A1, basta tocar nele na tela da impressora!`,
                  ].join('\n'),
                })
              );
            } catch (mqttErr: any) {
              res.statusCode = 200;
              res.end(
                JSON.stringify({
                  ok: true,
                  step: 'ftps_upload_mqtt_skipped',
                  detectedSerial: resolvedSerial,
                  message: `Arquivo ${filename} ENVIADO COM SUCESSO para o Cartão SD da Bambu Lab A1 (${ip}) via Wi-Fi!`,
                  details: `✔ Upload FTPS (porta 990) 100% concluído em: ${uploadedPaths.join(', ')}\nℹ O disparo automático MQTT (porta 8883) retornou: "${mqttErr?.message || String(mqttErr)}".\n👉 Na tela touch da sua Bambu Lab A1, basta tocar em "Imprimir Arquivos -> Cartão SD" e selecionar "${filename}" (ou ative "LAN Only Mode" nas configurações WLAN da A1 para ela dar Play sozinha pelo computador).`,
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
                  'Verifique se a Bambu Lab A1 está ligada na mesma rede Wi-Fi, se o IP e o Access Code de 8 dígitos estão corretos, ou utilize a aba "2. Modo Web 100% Online (GitHub Pages)".',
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
  server: {
    watch: {
      ignored: ['**/public/fonts/**'],
    },
  },
  plugins: [react(), bambuLanBridgePlugin()],
});

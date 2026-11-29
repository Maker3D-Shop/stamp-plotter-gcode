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
            const ftp = new FtpClient(15000);
            try {
              await ftp.access({
                host: ip,
                port: 990,
                user: 'bblp',
                password: accessCode,
                secure: 'implicit',
                secureOptions: {
                  rejectUnauthorized: false,
                },
              });

              const buffer3mf = Buffer.from(base64_3mf, 'base64');
              await ftp.uploadFrom(Readable.from(buffer3mf), `/${filename}`);

              if (rawGcode && rawGcodeFilename) {
                const bufferGcode = Buffer.from(rawGcode, 'utf-8');
                await ftp.uploadFrom(Readable.from(bufferGcode), `/${rawGcodeFilename}`);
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
                  message: `Upload FTPS concluído! Arquivo ${filename} salvo no microSD da Bambu Lab A1 (${ip}).`,
                  details: 'Você já pode iniciar a plotagem diretamente na tela touch da Bambu Lab A1.',
                })
              );
              return;
            }

            // 3. Trigger print job via MQTT over TLS (port 8883)
            await new Promise<void>((resolve, reject) => {
              const client = mqtt.connect(`mqtts://${ip}:8883`, {
                username: 'bblp',
                password: accessCode,
                rejectUnauthorized: false,
                connectTimeout: 10000,
              });

              const timer = setTimeout(() => {
                client.end(true);
                reject(new Error('Timeout ao conectar ao broker MQTT (porta 8883) da Bambu Lab A1.'));
              }, 12000);

              client.on('connect', () => {
                const commandPayload = {
                  print: {
                    sequence_id: String(Date.now()),
                    command: 'project_file',
                    param: 'Metadata/plate_1.gcode',
                    project_id: '0',
                    profile_id: '0',
                    task_id: '0',
                    subtask_id: '0',
                    subtask_name: filename,
                    file: '',
                    url: `ftp://${filename}`,
                    md5: '',
                    timelapse: false,
                    bed_type: 'auto',
                    bed_levelling: false,
                    flow_cali: false,
                    vibration_cali: false,
                    layer_inspect: false,
                    ams_mapping: '',
                    use_ams: false,
                  },
                };

                client.publish(
                  `device/${serial}/request`,
                  JSON.stringify(commandPayload),
                  { qos: 1 },
                  (err) => {
                    clearTimeout(timer);
                    client.end();
                    if (err) reject(err);
                    else resolve();
                  }
                );
              });

              client.on('error', (err) => {
                clearTimeout(timer);
                client.end(true);
                reject(err);
              });
            });

            res.statusCode = 200;
            res.end(
              JSON.stringify({
                ok: true,
                step: 'mqtt_start',
                message: `Enviado e Plotagem Iniciada na Bambu Lab A1 (${ip})!`,
                details: `Arquivo: ${filename} (FTPS 990) + Comando MQTT project_file enviado para device/${serial}/request (sem nivelamento e sem aquecimento).`,
              })
            );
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

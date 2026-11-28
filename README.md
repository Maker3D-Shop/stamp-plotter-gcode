# Pacote de Handoff para Google Antigravity — StampPlotter G-Code

Este pacote contém todos os dados processados a partir da foto original dos vistos da **Profª Maisa (3ª Etapa - Química)**, prontos para você abrir diretamente no **Google Antigravity** e gerar o site de plotagem `.gcode`.

## Passo a passo rápido

1. Extraia este arquivo `.zip` em uma pasta no seu computador (ex.: `stamp-plotter-gcode/`).
2. Abra essa pasta como workspace no **Google Antigravity**.
3. Abra o arquivo `PROMPT_ANTIGRAVITY.md` e cole o bloco **"Comando para colar no Antigravity"** no chat do agente (ou simplesmente diga ao agente: *"Leia `PROMPT_ANTIGRAVITY.md` e todos os arquivos de `data/`, `assets/`, `public/fonts/` e `samples/` e execute o projeto completo."*).

## Estrutura incluída

- `PROMPT_ANTIGRAVITY.md` — Prompt técnico completo para o agente do Antigravity.
- `data/stamp_geometry_spec.json` — Coordenadas 1:1 da molécula de serotonina, textos fixos, 4 slots de data dinâmica, parâmetros de hatch e presets de plotter (Eixo Z / Marlin / Klipper / Bambu / GRBL Servo).
- `data/vistos_processados.json` — Catálogo completo dos **12 vistos** encontrados na foto (data, capítulo, turma `Q1`/`Q2`, coluna, bbox em pixels, posição estimada em mm na folha, inclinação e métricas de tinta).
- `data/calibration_report.json` — Relatório de calibração da escala (`0,3919 mm/px`) baseado nas pautas do Caderno Inteligente Jandaia.
- `assets/svg/` — 3 SVGs vetoriais puros em escala 1:1 (`mm`): traço central da molécula, parte superior completa e exemplo completo `07 OUT. 2026`.
- `assets/reference_vistos/` — Todos os **12 recortes individuais nivelados** dos vistos, o mosaico `painel_12_vistos_processados.png` e a sobreposição 1:1 `sobreposicao_calibracao_1to1.png`.
- `public/fonts/` — As 3 fontes `.ttf` reais embarcadas localmente (`DejaVuSans-Bold.ttf`, `NotoSans-SemiBold.ttf`, `LiberationSansNarrow-Bold.ttf`) para uso imediato com `opentype.js`.
- `samples/` — Arquivo `.gcode` golden de referência (`exemplo_plotter_07_OUT_2026.gcode`), `exemplo_dry_run_07_OUT_2026.gcode` e a prévia renderizada `preview_gcode_07_OUT_2026.png`.

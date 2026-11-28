# Prompt para Google Antigravity — StampPlotter G-Code

> **Como usar:** Extraia este pacote em uma pasta local, abra a pasta no **Google Antigravity** e cole o comando abaixo no chat do agente. Todos os dados processados dos 12 vistos, fontes `.ttf`, SVGs 1:1 e o `.gcode` golden de referência já estão dentro deste workspace.

---

## Comando para colar no Antigravity

Leia integralmente os arquivos já presentes neste workspace antes de escrever código:
- `data/stamp_geometry_spec.json` (geometria exata 1:1 da molécula, fontes, slots de data e presets de plotter)
- `data/vistos_processados.json` (os 12 vistos catalogados e processados da foto original, com datas, capítulos, posições estimadas na folha e recortes)
- `data/calibration_report.json` (calibração de escala mm/px a partir do caderno)
- `assets/svg/` (SVGs vetoriais 1:1 da molécula e do carimbo)
- `assets/reference_vistos/` (recortes nivelados dos 12 vistos + `sobreposicao_calibracao_1to1.png`)
- `public/fonts/` (as 3 fontes `.ttf` locais já verificadas: `DejaVuSans-Bold.ttf`, `NotoSans-SemiBold.ttf`, `LiberationSansNarrow-Bold.ttf`)
- `samples/exemplo_plotter_07_OUT_2026.gcode` e `samples/preview_gcode_07_OUT_2026.png` (arquivo golden de referência para validar o seu gerador)

Com base nesses dados, construa a aplicação web **StampPlotter G-Code** (100% client-side em **Vite + React + TypeScript + Tailwind CSS**) para gerar `.gcode` de **plotter 2D (caneta no papel)** reproduzindo este carimbo com data totalmente editável na mesma proporção 1:1.

### Requisitos obrigatórios

1. **Fonte de Verdade Única (`data/stamp_geometry_spec.json` e `data/vistos_processados.json`)**
   - Importe os JSONs diretamente no projeto (ou copie para `src/data/`) para que as coordenadas da molécula, posições dos textos (`VISTO!`, `Profª Maisa`), centros X dos 4 slots da data (`dezena_dia`, `unidade_dia`, `mes`, `ano`) e presets de plotter nunca divirjam da especificação calibrada.
   - Inclua uma aba/drawer **"Catálogo dos 12 Vistos Processados"** que lista os 12 vistos extraídos da foto (`vistos_processados.json`) com miniatura do recorte real, data, capítulo/turma (`Q1`/`Q2`) e botão **"Carregar esta data/posição no Plotter"** (permitindo reproduzir qualquer visto da página ou importar toda a folha em lote).

2. **Motor Vetorial + Preenchimento (Hatch) no Navegador**
   - Carregue as 3 fontes locais de `public/fonts/` usando `opentype.js` (zero dependência de CDN).
   - Converta as curvas Bézier das letras em polígonos com tolerância `<= 0.04 mm`, preservando furos internos (`O`, `P`, `a`, `0`, `6`, `8`, `9`) via regra even-odd.
   - Implemente preenchimento por hachura (**scanline hatch**) com ângulo configurável (padrão `45°`) e espaçamento configurável (padrão `0.25 mm`), suportando os modos: **Apenas Contorno**, **Apenas Hatch** e **Contorno + Hatch** (padrão).
   - Desenhe a molécula de serotonina exatamente pelas polilinhas de `stamp_geometry_spec.json` (com opção de passada simples ou dupla com offset de `0.25 mm`) + círculos concêntricos nos terminais `-OH` e `-NH2`.
   - Otimize a ordem dos traços com **nearest-neighbor** (invertendo o sentido de polilinhas abertas quando o fim estiver mais próximo) para reduzir viagens no ar (`G0`).

3. **Montagem de Data, Múltiplos Carimbos e Controle de Folha**
   - Seleção livre de:
     - **Dia:** `01` a `31` (ou dígitos individuais `0`–`9` nos slots de dezena e unidade)
     - **Mês:** `JAN.` a `DEZ.`
     - **Ano:** `2026`, `2027` ou ano customizado
   - Suporte a **1 ou múltiplos carimbos** na mesma folha (lista editável com posição `X, Y` em mm, data e rotação opcional), além de um botão **"Importar Lote dos 12 Vistos"** usando as posições estimadas da folha.
   - Presets de mesa/papel (`220x220 mm`, `256x256 mm`, `A4 210x297 mm`), escala global (padrão `100%`) e offset X/Y da caneta em relação ao cabeçote.

4. **Exportação de `.gcode` (Plotter 2D — SEM extrusão e SEM aquecimento)**
   - Suportar os 3 presets de máquina definidos em `stamp_geometry_spec.json`:
     - Impressora 3D com caneta no eixo Z (`Marlin / Klipper`: `G0 Z{up}` / `G1 Z{down}`)
     - Bambu Lab A1 / 256 mm (Eixo Z)
     - Plotter CNC / GRBL (`Servo M3 S{up}` / `M3 S{down}` + `G4 P{dwell}`)
   - Botões de exportação:
     1. **Baixar `.gcode` de Plotagem** (`carimbo_DD_MMM_AAAA.gcode`)
     2. **Baixar `.gcode` Dry Run (Enquadramento)** — percorre o retângulo externo com a caneta levantada para conferência no papel
     3. **Baixar `.svg` Vetorial (1:1 em mm)**

5. **Visualizador Interativo + Simulador Animado**
   - Canvas 2D com grade em milímetros, zoom/pan e visualização diferenciada de `G1` (desenho) e `G0` (viagem no ar, com toggle).
   - Controle de **Play / Pause + Slider** animando a ponta da caneta traço a traço.
   - Painel de estatísticas (distância de desenho, distância de viagem, número de levantamentos da caneta e tempo estimado) + visualizador do texto `.gcode` com botão de copiar.

### Critérios de validação antes de finalizar
1. Rode o servidor Vite localmente e abra a aplicação no navegador integrado.
2. Gere o `.gcode` para `07 OUT. 2026` na origem `(X=50, Y=50)`, modo **Contorno + Hatch** (`0.25 mm`, `45°`), e compare com o arquivo golden `samples/exemplo_plotter_07_OUT_2026.gcode`:
   - Zero comandos de extrusão (`E`) e zero aquecimento (`M109`, `M190`, `M104 S>0`).
   - Bounding box do desenho entre `X ≈ 50..79 mm` e `Y ≈ 50..65.1 mm` (`~29.0 x 15.1 mm`).
   - Furos internos de `O`, `P`, `a`, `0`, `6` limpos (sem linhas de hatch atravessando o interior).
3. Entregue um Artifact final com os comandos para rodar o projeto e o resultado da comparação com o arquivo golden.

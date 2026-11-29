import { PlotterConfig } from './types';

/**
 * Generates the authentic Bambu Lab A1 startup & homing sequence provided by the user:
 * - Mode 1 (`BAMBU_A1_NATIVE_PLOTTER` - Default):
 *   Includes the official A1 initialization (`G392 S0`, `M9833.2`), start printer melody (`M1006`),
 *   avoid endstop (`G380 S2 Z40` / `G380 S3 Z-15`), motor current & cog noise reduction (`M982.2 S1`),
 *   A1 homing (`G28 X`, move to `X128 Y254`, `G28 Z P0`), build plate detect (`M1002 judge_flag build_plate_detect_flag`),
 *   mech mode fast check (`M970.3` / `M974` / `M975 S1`), Textured PEI Z offset (`G29.1 Z-0.02`),
 *   and laser/fan turn-off (`M960`, `M106 S0`), keeping heaters at 0°C (`M104 S0`, `M140 S0`) and skipping nozzle purge/wipe so the pen is 100% safe!
 *
 * - Mode 2 (`BAMBU_A1_FULL_RAW`):
 *   Includes the full Bambu Lab A1 start block verbatim (with all sections, mech check, and bed leveling flags,
 *   replacing unresolved slicer variables `{...}` with safe plotter values `S0` / `E0`).
 */
export function buildBambuA1StartSequence(
  config: PlotterConfig,
  bboxMinX: number,
  bboxMinY: number,
  bboxWidth: number,
  bboxHeight: number
): string[] {
  const lines: string[] = [];

  if (config.homeMode === 'BAMBU_A1_SAFE_QUICK') {
    lines.push('M104 S0 ; Plotter 2D: bico frio');
    lines.push('M140 S0 ; Plotter 2D: mesa fria');
    if (config.playBambuStartSound) {
      lines.push(';=====start printer sound ===================');
      lines.push('M17');
      lines.push('M400 S1');
      lines.push('M1006 S1');
      lines.push('M1006 A0 B10 L100 C37 D10 M60 E37 F10 N60');
      lines.push('M1006 A0 B10 L100 C41 D10 M60 E41 F10 N60');
      lines.push('M1006 A0 B10 L100 C44 D10 M60 E44 F10 N60');
      lines.push('M1006 W');
      lines.push(';=====start printer sound ===================');
    }
    lines.push(';===== SAFE QUICK HOMING A1 =====');
    lines.push('');
    lines.push('G90');
    lines.push('');
    lines.push('; 1. Levantar Z');
    lines.push('G91');
    lines.push('G1 Z5 F1200');
    lines.push('G90');
    lines.push('');
    lines.push('; 2. Referenciar X');
    lines.push('G28 X');
    lines.push('');
    lines.push('; 3. Referenciar Y');
    lines.push('G28 Y');
    lines.push('');
    lines.push('; 4. Posicionar no centro');
    lines.push('G1 X128 Y128 F12000');
    lines.push('M400');
    lines.push('');
    lines.push('; 5. Ir para regiao traseira de limpeza');
    lines.push('G1 Y250 F6000');
    lines.push('M400');
    lines.push('');
    lines.push('; 6. Preparar deteccao de Z');
    lines.push('; ATENCAO: manter a rotina original de deteccao');
    lines.push('; de contato do bico da Bambu Lab A1.');
    lines.push('M1002 gcode_claim_action : 13');
    lines.push('G0 X128 F30000');
    lines.push('G0 Y254 F3000');
    lines.push('G91');
    lines.push('G1 Z-5 F1200');
    lines.push('G90');
    lines.push('G28 Z P0 T140 ; home z with low precision (rotina original de contato A1)');
    lines.push('M1002 judge_flag build_plate_detect_flag');
    lines.push('M622 S1');
    lines.push('  G39.4');
    lines.push('  G90');
    lines.push('  G1 Z5 F1200');
    lines.push('M623');
    lines.push('');
    lines.push('; 7. Levantar Z apos a referencia');
    lines.push('G91');
    lines.push('G1 Z5 F1200');
    lines.push('G90');
    lines.push('');
    lines.push('M400');
    if (config.bambuTexturedPeiOffset) {
      lines.push('G29.1 Z-0.02 ; for Textured PEI Plate');
    }
    lines.push('M960 S1 P0 ; turn off laser');
    lines.push('M960 S2 P0 ; turn off laser');
    lines.push('M106 S0 ; turn off fan');
    lines.push('M975 S1 ; turn on mech mode supression');
    lines.push('M211 X0 Y0 Z0 ; turn off soft endstop');
    lines.push(`G0 Z${config.zSafeTravelMm.toFixed(2)} F${config.feedrateZMmMin} ; Sobe caneta para altura segura (${config.zSafeTravelMm.toFixed(2)}mm)`);
    lines.push(';===== END SAFE HOMING =====');
    return lines;
  }

  lines.push(';===== machine: A1 =========================');
  lines.push(';===== date: 20260513 ==================');
  lines.push('G392 S0');
  lines.push('M9833.2');
  lines.push(';M400');
  lines.push(';M73 P1.717');
  lines.push('');
  lines.push(';===== start to heat heatbead&hotend (Plotter 2D: S0 Cold) ==========');
  lines.push('M1002 gcode_claim_action : 2');
  lines.push('M1002 set_filament_type:PLA');
  lines.push('M104 S0 ; Plotter 2D: bico frio');
  lines.push('M140 S0 ; Plotter 2D: mesa fria');
  lines.push('');

  if (config.playBambuStartSound) {
    lines.push(';=====start printer sound ===================');
    lines.push('M17');
    lines.push('M400 S1');
    lines.push('M1006 S1');
    lines.push('M1006 A0 B10 L100 C37 D10 M60 E37 F10 N60');
    lines.push('M1006 A0 B10 L100 C41 D10 M60 E41 F10 N60');
    lines.push('M1006 A0 B10 L100 C44 D10 M60 E44 F10 N60');
    lines.push('M1006 A0 B10 L100 C0 D10 M60 E0 F10 N60');
    lines.push('M1006 A43 B10 L100 C46 D10 M70 E39 F10 N80');
    lines.push('M1006 A0 B10 L100 C0 D10 M60 E0 F10 N80');
    lines.push('M1006 A0 B10 L100 C43 D10 M60 E39 F10 N80');
    lines.push('M1006 A0 B10 L100 C0 D10 M60 E0 F10 N80');
    lines.push('M1006 A0 B10 L100 C41 D10 M80 E41 F10 N80');
    lines.push('M1006 A0 B10 L100 C44 D10 M80 E44 F10 N80');
    lines.push('M1006 A0 B10 L100 C49 D10 M80 E49 F10 N80');
    lines.push('M1006 A0 B10 L100 C0 D10 M80 E0 F10 N80');
    lines.push('M1006 A44 B10 L100 C48 D10 M60 E39 F10 N80');
    lines.push('M1006 A0 B10 L100 C0 D10 M60 E0 F10 N80');
    lines.push('M1006 A0 B10 L100 C44 D10 M80 E39 F10 N80');
    lines.push('M1006 A0 B10 L100 C0 D10 M60 E0 F10 N80');
    lines.push('M1006 A43 B10 L100 C46 D10 M60 E39 F10 N80');
    lines.push('M1006 W');
    lines.push('M18');
    lines.push(';=====start printer sound ===================');
    lines.push('');
  }

  lines.push(';=====avoid end stop =================');
  lines.push('G91');
  lines.push('G380 S2 Z40 F1200');
  lines.push('G380 S3 Z-15 F1200');
  lines.push('G90');
  lines.push('');
  lines.push(';===== reset machine status =================');
  lines.push(';M290 X39 Y39 Z8');
  lines.push('M204 S6000');
  lines.push('M630 S0 P0');
  lines.push('G91');
  lines.push('M17 Z0.3 ; lower the z-motor current');
  lines.push('G90');
  lines.push('M17 X0.65 Y1.2 Z0.6 ; reset motor current to default');
  lines.push('M960 S5 P1 ; turn on logo lamp');
  lines.push('G90');
  lines.push('M220 S100 ;Reset Feedrate');
  lines.push('M221 S100 ;Reset Flowrate');
  lines.push('M73.2   R1.0 ;Reset left time magnitude');
  lines.push('');
  lines.push(';====== cog noise reduction=================');
  lines.push('M982.2 S1 ; turn on cog noise reduction');
  lines.push('');
  lines.push('M1002 gcode_claim_action : 13');
  lines.push('G28 X');
  lines.push('G91');
  lines.push('G1 Z5 F1200');
  lines.push('G90');
  lines.push('G0 X128 F30000');
  lines.push('G0 Y254 F3000');
  lines.push('G91');
  lines.push('G1 Z-5 F1200');
  lines.push('G90');
  lines.push('G28 Z P0 T140; home z with low precision');
  lines.push('M104 S0');
  lines.push('');
  lines.push('M1002 judge_flag build_plate_detect_flag');
  lines.push('M622 S1');
  lines.push('  G39.4');
  lines.push('  G90');
  lines.push('  G1 Z5 F1200');
  lines.push('M623');
  lines.push('');

  if (config.homeMode === 'BAMBU_A1_FULL_RAW') {
    lines.push(';===== mech mode fast check start =====================');
    lines.push('M1002 gcode_claim_action : 3');
    lines.push('G1 X128 Y128 F20000');
    lines.push('G1 Z5 F1200');
    lines.push('M400 P200');
    lines.push('M970.3 Q1 A5 K0 O3');
    lines.push('M974 Q1 S2 P0');
    lines.push('M970.2 Q1 K1 W58 Z0.1');
    lines.push('M974 S2');
    lines.push('G1 X128 Y128 F20000');
    lines.push('G1 Z5 F1200');
    lines.push('M400 P200');
    lines.push('M970.3 Q0 A10 K0 O1');
    lines.push('M974 Q0 S2 P0');
    lines.push('M970.2 Q0 K1 W78 Z0.1');
    lines.push('M974 S2');
    lines.push('M975 S1');
    lines.push('G1 F30000');
    lines.push('G1 X0 Y5');
    lines.push('G28 X ; re-home XY');
    lines.push('G1 Z4 F1200');
    lines.push(';===== mech mode fast check end =======================');
    lines.push('');
    lines.push(';===== bed leveling & home after wipe mouth ===========');
    lines.push('M1002 judge_flag g29_before_print_flag');
    lines.push('G90');
    lines.push('G1 Z5 F1200');
    lines.push('G1 X0 Y0 F30000');
    lines.push('G29.2 S1 ; turn on ABL');
    lines.push('M106 S0 ; turn off fan , too noisy');
    lines.push('M622 J1');
    lines.push('    M1002 gcode_claim_action : 1');
    lines.push(
      `    G29 A1 X${bboxMinX.toFixed(2)} Y${bboxMinY.toFixed(2)} I${Math.max(10, bboxWidth).toFixed(2)} J${Math.max(10, bboxHeight).toFixed(2)}`
    );
    lines.push('    M400');
    lines.push('    M500 ; save cali data');
    lines.push('M623');
    lines.push('M1002 judge_flag g29_before_print_flag');
    lines.push('M622 J0');
    lines.push('    M1002 gcode_claim_action : 13');
    lines.push('    G28');
    lines.push('M623');
    lines.push('');
  } else {
    // BAMBU_A1_NATIVE_PLOTTER: Final clean XY re-home after Z home
    lines.push('M975 S1 ; turn on mech mode suppression');
    lines.push('G90');
    lines.push('G1 Z5 F1200');
    lines.push('G1 X0 Y5 F30000');
    lines.push('G28 X ; re-home XY');
    lines.push('');
  }

  lines.push(';========turn off light and prepare plotter mode =============');
  lines.push('M1002 gcode_claim_action : 0');
  lines.push('M400');
  if (config.bambuTexturedPeiOffset) {
    lines.push(';===== for Textured PEI Plate , lower the nozzle as the nozzle was touching topmost of the texture when homing ==');
    lines.push('G29.1 Z-0.02 ; for Textured PEI Plate');
  }
  lines.push('M960 S1 P0 ; turn off laser');
  lines.push('M960 S2 P0 ; turn off laser');
  lines.push('M106 S0 ; turn off fan');
  lines.push('M106 P2 S0 ; turn off big fan');
  lines.push('M106 P3 S0 ; turn off chamber fan');
  lines.push('M975 S1 ; turn on mech mode supression');
  lines.push('G90');
  lines.push('T1000');
  lines.push('M211 X0 Y0 Z0 ;turn off soft endstop');
  lines.push('M1007 S1 ; turn on mass estimation');
  lines.push('G29.4');
  lines.push(`G0 Z${config.zSafeTravelMm.toFixed(2)} F${config.feedrateZMmMin} ; Sobe caneta para altura segura (${config.zSafeTravelMm.toFixed(2)}mm)`);

  return lines;
}

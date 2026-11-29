@echo off
title StampPlotter G-Code - Ponte Local Wi-Fi Bambu Lab A1 (FTPS 990 + MQTT 8883)
echo ============================================================================
echo   StampPlotter G-Code - Ponte Local Wi-Fi para Bambu Lab A1
echo   Esta janela conecta o site (Local ou GitHub Pages) direto ao Wi-Fi da A1
echo   URL Local: http://127.0.0.1:5173/
echo ============================================================================
cd /d "%~dp0"
call npx.cmd vite --host 127.0.0.1 --port 5173
pause

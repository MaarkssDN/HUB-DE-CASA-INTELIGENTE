@echo off
chcp 65001 > nul
title Hub de Casa Inteligente
cls
echo ========================================================
echo       HUB DE CASA INTELIGENTE - ASSISTENTE & IA
echo ========================================================
echo.
echo  1. Iniciando o servidor da ponte na porta 8099...
echo  2. Abrindo o painel no seu navegador: http://localhost:8099
echo     (Acesso tambem disponivel por http://192.168.0.179:8099)
echo.
echo  (Mantenha esta janela aberta enquanto estiver usando o Hub)
echo ========================================================
echo.

start "" "http://localhost:8099"
node server.js

if %ERRORLEVEL% NEQ 0 (
    echo.
    echo [ERRO] O Node.js nao conseguiu iniciar o servidor.
    echo Verifique se o Node.js esta instalado ou se a porta 8099 ja esta em uso.
    pause
)

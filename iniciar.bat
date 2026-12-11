@echo off
chcp 65001 > nul
title Hub de Casa Inteligente
cd /d "%~dp0"
cls
echo ========================================================
echo       HUB DE CASA INTELIGENTE
echo ========================================================
echo.
where node >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    echo [ERRO] Node.js nao encontrado. Instale em https://nodejs.org e tente de novo.
    pause
    exit /b 1
)
echo  Subindo a ponte na porta 8099...
echo  O painel abre em http://127.0.0.1:8099
echo  (Mantenha esta janela aberta enquanto estiver usando o Hub)
echo ========================================================
echo.
start "" /min cmd /c "timeout /t 2 >nul & start http://127.0.0.1:8099"
node server.js
if %ERRORLEVEL% NEQ 0 (
    echo.
    echo [ERRO] O servidor nao conseguiu iniciar.
    echo Verifique se a porta 8099 ja esta em uso por outro programa.
    pause
)

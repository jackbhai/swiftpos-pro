@echo off
REM SwiftPOS Pro — Local Server start (Windows)
cd /d "%~dp0"
where node >nul 2>nul
if %errorlevel% neq 0 (
  echo Node.js nahi mila. Pehle https://nodejs.org se Node 18+ install karo, phir dobara chalao.
  pause
  exit /b 1
)
if "%PORT%"=="" set PORT=8787
node server\server.cjs
pause

@echo off
setlocal
cd /d "%~dp0"
title PIXELFORGE // Local Server

echo.
echo   ####  PIXELFORGE  //  8-BIT PIXEL LAB  ####
echo.
echo   Booting local server...
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo   [ERROR] Node.js was not found.
  echo   Install Node.js 18+ from https://nodejs.org/ and try again.
  echo.
  pause
  exit /b 1
)

start "" /b node serve.mjs

powershell -NoProfile -ExecutionPolicy Bypass -Command "for ($i = 0; $i -lt 40; $i++) { try { $response = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:5173/' -TimeoutSec 1; if ($response.StatusCode -eq 200) { exit 0 } } catch {}; Start-Sleep -Milliseconds 250 }; exit 1"

if errorlevel 1 (
  echo   [ERROR] The server did not start.
  echo   Port 5173 may already be in use. Close the other server and retry.
  echo.
  pause
  exit /b 1
)

start "" "http://127.0.0.1:5173/"

echo   ==================================================
echo    PIXELFORGE is running at:
echo    http://127.0.0.1:5173/
echo.
echo    Close this window to stop the server.
echo   ==================================================
echo.

pause >nul

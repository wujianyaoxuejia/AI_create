@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
title Herta Space Station

echo.
echo  ==========================================
echo    HERTA SPACE STATION - STRUCTURAL ARCHIVE
echo  ==========================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js was not found.
  echo Please install Node.js from https://nodejs.org/ and try again.
  echo.
  pause
  exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
  echo [ERROR] npm was not found. Please reinstall Node.js.
  echo.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo [FIRST RUN] Installing dependencies, please wait...
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo.
    echo [ERROR] Dependency installation failed. Check your network and try again.
    echo.
    pause
    exit /b 1
  )
  echo.
  echo [Dependencies installed]
  echo.
)

echo Starting the local server and opening your browser...
echo Keep this window open while using the station.
echo Close this window to stop the server.
echo.

call npm run dev -- --open
set EXIT_CODE=%errorlevel%

echo.
if not "%EXIT_CODE%"=="0" (
  echo [ERROR] The server exited with an error. See the messages above.
) else (
  echo The local server has stopped.
)
echo.
pause
endlocal

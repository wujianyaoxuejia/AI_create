@echo off
setlocal
cd /d "%~dp0"

rem Full app: static files + /api/* (command deck). Requires Node.js.
where node >nul 2>nul
if not errorlevel 1 (
  start "" http://localhost:8787/
  node server/index.mjs
  goto :eof
)

rem Fallback: static only. The 3D scene works, the AI command deck does not.
where python >nul 2>nul
if not errorlevel 1 (
  echo Node.js not found: serving static files only, the AI command deck is disabled.
  start "" http://localhost:8080/
  python -m http.server 8080
  goto :eof
)

echo Node.js or Python was not found.
echo Run any static HTTP server in this folder and open index.html from it.
pause
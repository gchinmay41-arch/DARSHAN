@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if not %errorlevel%==0 (
  echo Node.js is required to preview this project locally.
  echo Install Node.js from nodejs.org and run this file again.
  pause
  exit /b 1
)
node "%~dp0dev-server.js"
if not %errorlevel%==0 pause
endlocal


@echo off
setlocal
cd /d "%~dp0"

where py >nul 2>nul
if %errorlevel%==0 (
  start "GreenConnect local server" cmd /k py -3 -m http.server 8000
  goto open_preview
)

where python >nul 2>nul
if %errorlevel%==0 (
  start "GreenConnect local server" cmd /k python -m http.server 8000
  goto open_preview
)

if exist "%LocalAppData%\Programs\Python\Python314\python.exe" (
  start "GreenConnect local server" "%LocalAppData%\Programs\Python\Python314\python.exe" -m http.server 8000
  goto open_preview
)

echo Python 3 is required to preview this project locally.
echo Install Python from python.org, then run this file again.
pause
exit /b 1

:open_preview
timeout /t 2 /nobreak >nul
start "" http://localhost:8000
echo Keep the GreenConnect local server window open while using the preview.
endlocal


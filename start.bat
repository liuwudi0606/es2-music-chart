@echo off
set PYTHONDONTWRITEBYTECODE=1
cd /d "%~dp0"

where py >nul 2>nul
if errorlevel 1 goto no_py

echo Starting local server at http://127.0.0.1:8788/
echo Press Ctrl+C to stop.
start "" "http://127.0.0.1:8788/"
py -3 -m http.server 8788
goto end

:no_py
echo Python launcher "py" not found. Install Python 3 and retry.
pause

:end
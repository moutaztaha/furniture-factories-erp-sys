@echo off
REM ============================================================
REM PMS Update Builder — RUN ON DEV PC
REM ============================================================
REM Double-click this file on the DEV PC to build an update
REM package (.zip) ready to copy to the live PC.
REM ============================================================

setlocal
cd /d "%~dp0"

echo.
echo ============================================================
echo   PMS - Building Update Package
echo ============================================================
echo.
echo   Project root: %CD%
echo.

REM ── Check Node.js is available ─────────────────────────────
where node >nul 2>&1
if errorlevel 1 (
  echo ERROR: Node.js is not installed or not in PATH.
  echo Install Node.js from https://nodejs.org and try again.
  pause
  exit /b 1
)

REM ── Run the build script ───────────────────────────────────
node scripts\build-update-package.js
if errorlevel 1 (
  echo.
  echo ERROR: Build failed. See messages above.
  pause
  exit /b 1
)

echo.
echo ============================================================
echo   DONE - Update package built successfully!
echo ============================================================
echo.
echo   Look for: pms-update-*.zip in this folder
echo.
echo   NEXT STEPS:
echo     1. Copy the .zip file to the LIVE PC
echo     2. Place it in the LIVE PMS folder
echo     3. Run APPLY-UPDATE.bat on the LIVE PC
echo.
pause
endlocal

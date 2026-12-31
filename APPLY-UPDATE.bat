@echo off
REM ============================================================
REM PMS Update Installer - RUN ON LIVE PC
REM ============================================================
setlocal enabledelayedexpansion
cd /d "%~dp0"

set "LOGFILE=%CD%\update.log"

echo. > "%LOGFILE%"
echo ============================================================ >> "%LOGFILE%"
echo PMS Update Run - %DATE% %TIME% >> "%LOGFILE%"
echo ============================================================ >> "%LOGFILE%"
echo Project root: %CD% >> "%LOGFILE%"

echo.
echo ============================================================
echo   PMS - Applying Update
echo ============================================================
echo.
echo   Project root: %CD%
echo   Log file:     %LOGFILE%
echo.

REM ── Check Node.js ──────────────────────────────────────────
where node >nul 2>&1
if errorlevel 1 (
  echo ERROR: Node.js is not installed or not in PATH.
  echo Install Node.js from https://nodejs.org and try again.
  echo ERROR: Node.js not found >> "%LOGFILE%"
  goto :error_exit
)

node --version >> "%LOGFILE%" 2>&1

REM ── Find the update zip ────────────────────────────────────
set "UPDATE_FILE="
for /f "delims=" %%F in ('dir /b /o-d pms-update-*.zip 2^>nul') do (
  set "UPDATE_FILE=%%F"
  goto :found
)
:found

if "%UPDATE_FILE%"=="" (
  echo ERROR: No update package found.
  echo.
  echo Please copy a pms-update-*.zip file into this folder first:
  echo   %CD%
  echo ERROR: No pms-update-*.zip found >> "%LOGFILE%"
  goto :error_exit
)

echo   Found update file: %UPDATE_FILE%
echo Found update file: %UPDATE_FILE% >> "%LOGFILE%"
echo.

REM ── Confirm ────────────────────────────────────────────────
echo   This will:
echo     - Replace source code (backend/src, frontend/src, shared/src)
echo     - Reinstall npm dependencies
echo     - Rebuild the application
echo.
echo   These will be PRESERVED:
echo     - .env files (config)
echo     - backend/backups/ (database backups)
echo     - backend/uploads/ (user files)
echo     - Database data
echo.

set /p CONFIRM="Continue? (Y/N): "
if /i not "%CONFIRM%"=="Y" (
  echo Cancelled.
  goto :error_exit
)

echo.
echo ============================================================
echo   Step 1/3: Bootstrapping installer...
echo ============================================================
echo.

REM ── Ensure scripts folder exists ───────────────────────────
if not exist "scripts" mkdir "scripts"

REM ── Extract apply-update.js from the zip ───────────────────
echo   Extracting apply-update.js from the package...
echo Extracting apply-update.js from %UPDATE_FILE% >> "%LOGFILE%"

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "try { Add-Type -Assembly 'System.IO.Compression.FileSystem'; $zip = [IO.Compression.ZipFile]::OpenRead((Join-Path $PWD '%UPDATE_FILE%')); $found = $false; foreach ($entry in $zip.Entries) { if ($entry.FullName -eq 'scripts/apply-update.js') { $target = (Join-Path $PWD 'scripts\apply-update.js'); [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $target, $true); $found = $true; break } }; $zip.Dispose(); if (-not $found) { throw 'apply-update.js not found in zip' }; Write-Host 'OK' } catch { Write-Host ('ERROR: ' + $_.Exception.Message); exit 1 }" >> "%LOGFILE%" 2>&1

if errorlevel 1 (
  echo ERROR: Failed to extract apply-update.js from the zip.
  echo See log: %LOGFILE%
  echo.
  type "%LOGFILE%"
  goto :error_exit
)

if not exist "scripts\apply-update.js" (
  echo ERROR: apply-update.js was not extracted.
  echo See log: %LOGFILE%
  goto :error_exit
)

echo   apply-update.js extracted successfully.
echo.

REM ── Install adm-zip if missing ─────────────────────────────
echo ============================================================
echo   Step 2/3: Checking dependencies...
echo ============================================================
echo.

if not exist "node_modules\adm-zip" (
  echo   Installing adm-zip...
  echo Installing adm-zip >> "%LOGFILE%"
  call npm install adm-zip --save-dev --no-audit --no-fund >> "%LOGFILE%" 2>&1
  if errorlevel 1 (
    echo ERROR: Failed to install adm-zip.
    echo See log: %LOGFILE%
    goto :error_exit
  )
  echo   adm-zip installed.
) else (
  echo   adm-zip already installed.
)
echo.

REM ── Run the apply script ───────────────────────────────────
echo ============================================================
echo   Step 3/3: Applying update...
echo ============================================================
echo.

node scripts\apply-update.js "%UPDATE_FILE%"
set "APPLY_EXIT=%ERRORLEVEL%"

echo.
echo Exit code: %APPLY_EXIT% >> "%LOGFILE%"

if not "%APPLY_EXIT%"=="0" (
  echo.
  echo ERROR: Update failed with exit code %APPLY_EXIT%
  echo See log: %LOGFILE%
  echo.
  echo If you need to roll back, look in:
  echo   %CD%\.update-snapshots\
  goto :error_exit
)

echo.
echo ============================================================
echo   DONE - Update applied successfully!
echo ============================================================
echo.
echo   IMPORTANT: Restart your backend and frontend processes:
echo.
echo     - If using PM2:    pm2 restart all
echo     - If running dev:  Stop ^(Ctrl+C^) and run npm run dev again
echo     - If using a service:  restart it
echo.
echo   The update package is no longer needed.
echo   You can delete: %UPDATE_FILE%
echo.
echo   Full log saved to: %LOGFILE%
echo.
pause
endlocal
exit /b 0

:error_exit
echo.
echo ============================================================
echo   FAILED - The window will stay open so you can read above
echo ============================================================
echo.
pause
endlocal
exit /b 1

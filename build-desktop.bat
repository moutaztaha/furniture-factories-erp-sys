@echo off
setlocal
title PMS - Desktop Build
color 0E

REM Use the script's own folder as the project root (location-independent)
set "ROOT=%~dp0"
if "%ROOT:~-1%"=="\" set "ROOT=%ROOT:~0,-1%"

echo.
echo  ==============================================
echo    PMS - Building Desktop Installer (.exe)
echo    Root: %ROOT%
echo  ==============================================
echo.

REM ── Install dependencies ─────────────────────────
echo [1/3] Installing dependencies...
cd /d "%ROOT%\frontend"
call npm install --silent 2>nul
echo       Done.

REM ── Build and package ────────────────────────────
echo [2/3] Building frontend + packaging Electron app...
echo       This may take a few minutes...
echo.
call npm run electron:build

REM ── Check result ─────────────────────────────────
if %ERRORLEVEL% EQU 0 (
    echo.
    echo  ==============================================
    echo    Build complete!
    echo.
    echo    Installer location:
    echo    %ROOT%\frontend\dist-electron\
    echo.
    echo    Look for the .exe installer file.
    echo  ==============================================
    echo.
    echo [3/3] Opening output folder...
    if exist "%ROOT%\frontend\dist-electron" (
        explorer "%ROOT%\frontend\dist-electron"
    ) else (
        explorer "%ROOT%\frontend\dist"
    )
) else (
    echo.
    echo  ==============================================
    echo    Build failed! Check errors above.
    echo  ==============================================
)

echo.
pause
endlocal

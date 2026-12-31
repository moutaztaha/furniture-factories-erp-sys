@echo off
setlocal

title PMS - Production Management System
color 0A

REM Use the script's own folder as the project root (location-independent)
set "ROOT=%~dp0"
if "%ROOT:~-1%"=="\" set "ROOT=%ROOT:~0,-1%"
set "BACKEND=%ROOT%\backend"
set "FRONTEND=%ROOT%\frontend"

echo.
echo  ======================================================
echo    PMS - Production Management System
echo    Starting servers...
echo    Root: %ROOT%
echo  ======================================================
echo.

echo [1/5] Killing old Node processes...
taskkill /F /IM node.exe >nul 2>&1
timeout /t 2 /nobreak >nul
echo       Done.

echo [2/5] Installing backend dependencies...
cd /d "%BACKEND%"
call npm install --silent 2>nul
echo       Done.

echo [3/5] Installing frontend dependencies...
cd /d "%FRONTEND%"
call npm install --silent 2>nul
echo       Done.

echo [4/5] Starting backend dev server on port 3000...
cd /d "%BACKEND%"
start "PMS-Backend" cmd /k "title PMS Backend && color 0B && npm run dev"
echo       Waiting for backend...
timeout /t 8 /nobreak >nul

echo [5/5] Starting frontend dev server on port 5173...
cd /d "%FRONTEND%"
start "PMS-Frontend" cmd /k "title PMS Frontend && color 0D && npm run dev"
echo       Waiting for frontend...
timeout /t 5 /nobreak >nul

echo.
echo  Opening browser at http://localhost:5173
start "" "http://localhost:5173"

echo.
echo  ======================================================
echo    PMS is running
echo.
echo    Frontend:  http://localhost:5173
echo    Backend:   http://localhost:3000
echo    API Docs:  http://localhost:3000/api/docs
echo.
echo    Login:     admin@pms.local / admin123
echo.
echo    Press any key in this window to stop all Node processes.
echo  ======================================================
echo.
pause >nul

echo Stopping PMS servers...
taskkill /F /IM node.exe >nul 2>&1
echo Done. Goodbye!

endlocal

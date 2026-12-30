@echo off
setlocal
cd /d "%~dp0"

title SabYTDL - Launch
echo ============================================
echo   SabYTDL (Sabby Media Suite) - Launcher
echo ============================================
echo.

where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js was not found in PATH.
    echo Install Node.js LTS from https://nodejs.org/ and try again.
    pause
    exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
    echo [ERROR] npm was not found in PATH.
    pause
    exit /b 1
)

if not exist "node_modules\which" (
    echo [1/2] Installing dependencies ^(first run^)...
    call npm install
    if errorlevel 1 (
        echo [ERROR] npm install failed.
        pause
        exit /b 1
    )
) else if not exist "node_modules\electron" (
    echo [1/2] Installing missing dependencies...
    call npm install
    if errorlevel 1 (
        echo [ERROR] npm install failed.
        pause
        exit /b 1
    )
) else (
    echo [1/2] Dependencies already installed.
)

echo.
echo [2/2] Starting SabYTDL...
call npm start
if errorlevel 1 (
    echo.
    echo [ERROR] SabYTDL failed to start. See error output above.
    pause
    exit /b 1
)

pause

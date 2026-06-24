@echo off
setlocal
title Firefly III Portable Launcher

cd /d "%~dp0"

echo Firefly III Portable Launcher
echo.
echo This will check portable runtimes, install dependencies if needed, and start Firefly III.
echo.

powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0portable\scripts\launch-portable.ps1"
set "LAUNCHER_EXIT=%ERRORLEVEL%"

echo.
if not "%LAUNCHER_EXIT%"=="0" (
    echo Firefly III Portable could not start. See portable-data\launcher\launcher.log for details.
    echo.
    pause
    exit /b %LAUNCHER_EXIT%
)

echo Firefly III Portable closed.
echo.
pause
exit /b 0

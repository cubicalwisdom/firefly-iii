@echo off
setlocal

cd /d "%~dp0"

if exist "%~dp0Start Firefly III Portable.vbs" (
    start "" wscript.exe "%~dp0Start Firefly III Portable.vbs"
    exit /b 0
)

set "LAUNCH_SCRIPT=%~dp0portable\scripts\launch-portable.ps1"

powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -Command "Start-Process -WindowStyle Hidden -FilePath powershell.exe -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-File','%LAUNCH_SCRIPT%')"
exit /b 0

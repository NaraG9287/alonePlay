@echo off
cd /d "%~dp0"
call npm.cmd run dev -- --open
if errorlevel 1 (
    echo Failed to start the development server.
    pause
    exit /b 1
)
